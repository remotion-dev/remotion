type AnimationNode = {
	lastTimestamp: number;
	toValue: number;
	current: number;
	velocity: number;
	prevPosition?: number;
};

export type SpringConfig = {
	damping: number;
	mass: number;
	stiffness: number;
	overshootClamping: boolean;
};

const defaultSpringConfig: SpringConfig = {
	damping: 10,
	mass: 1,
	stiffness: 100,
	overshootClamping: false,
};

// Each insertion evicts the oldest entry once the cache is full.
function evictOldest<K, V>(cache: Map<K, V>, limit: number) {
	if (cache.size >= limit) {
		const oldest = cache.keys().next();
		if (!oldest.done) cache.delete(oldest.value);
	}
}

function createSpringStepper(config: SpringConfig) {
	const {damping} = config;
	const zeta = damping / (2 * Math.sqrt(config.stiffness * config.mass));
	const omega0 = Math.sqrt(config.stiffness / config.mass);
	const underDamped = zeta < 1;
	const omega1 = underDamped ? omega0 * Math.sqrt(1 - zeta ** 2) : 0;
	// Timestamps are rounded separately. Reuse only coefficients for an identical delta.
	const rates = new Map<number, readonly [number, number, number]>();
	return (animation: AnimationNode, now: number) => {
		const t = Math.min(now - animation.lastTimestamp, 64) / 1000;
		let rate = rates.get(t);
		if (!rate) {
			rate = underDamped
				? [
						Math.exp(-zeta * omega0 * t),
						Math.sin(omega1 * t),
						Math.cos(omega1 * t),
					]
				: [Math.exp(-omega0 * t), 0, 0];
			if (rates.size >= 32) rates.clear();
			rates.set(t, rate);
		}

		const v0 = -animation.velocity;
		const x0 = animation.toValue - animation.current;
		animation.prevPosition = animation.current;
		animation.lastTimestamp = now;
		if (underDamped) {
			const [envelope, sin, cos] = rate;
			const fragment =
				envelope * (sin * ((v0 + zeta * omega0 * x0) / omega1) + x0 * cos);
			animation.current = animation.toValue - fragment;
			animation.velocity =
				zeta * omega0 * fragment -
				envelope * (cos * (v0 + zeta * omega0 * x0) - omega1 * x0 * sin);
		} else {
			animation.current =
				animation.toValue - rate[0] * (x0 + (v0 + omega0 * x0) * t);
			animation.velocity =
				rate[0] * (v0 * (t * omega0 - 1) + t * x0 * omega0 * omega0);
		}
	};
}

// Store only completed requested frames and a bounded set of exact integer states.
// Fractional advances start from the same integer prefix as a cold calculation.
const requestedFrames = new Map<string, AnimationNode>();
const maxRequestedFrames = 2048;
const springCheckpoints = new Map<string, Map<number, AnimationNode>>();
const checkpointStride = 64;
const maxConfigs = 64;
const maxFramesPerConfig = 128;

function calculateFromIntegerCheckpoint(
	frame: number,
	fps: number,
	resolvedConfig: SpringConfig,
	configKey: string,
): AnimationNode {
	const cacheKey = `${frame}-${configKey}`;
	const cached = requestedFrames.get(cacheKey);
	if (cached) return cached;
	const frameClamped = Math.max(0, frame);
	// Only resume from an integer frame: fractional steps change the simulation.
	const previousFrame = Math.ceil(frameClamped) - 1;
	const previousAnimation =
		previousFrame >= 0
			? requestedFrames.get(`${previousFrame}-${configKey}`)
			: undefined;
	const lastInteger = Math.floor(frameClamped);
	let lastFrame = previousAnimation ? previousFrame : -1;
	let checkpoint = previousAnimation;
	let history: Map<number, AnimationNode> | undefined;
	if (lastInteger >= checkpointStride) {
		history = springCheckpoints.get(configKey);
		if (!history) {
			evictOldest(springCheckpoints, maxConfigs);
			history = new Map<number, AnimationNode>();
			springCheckpoints.set(configKey, history);
		}

		if (!previousAnimation) {
			for (const [savedFrame, savedState] of history) {
				if (savedFrame <= lastInteger && savedFrame > lastFrame) {
					lastFrame = savedFrame;
					checkpoint = savedState;
				}
			}
		}
	}

	// Advance an operation-owned state. A later seek can still reuse the checkpoint.
	const animation = checkpoint
		? {...checkpoint}
		: {
				toValue: 1,
				prevPosition: 0,
				lastTimestamp: 0,
				current: 0,
				velocity: 0,
			};
	// Duration normalization can produce NaN without executing a single step.
	// Preserve that behavior and perform physics validation only for real steps.
	if (lastFrame < lastInteger || frameClamped % 1 > 0) {
		const step = createSpringStepper(resolvedConfig);
		for (let f = lastFrame + 1; f <= lastInteger; f++) {
			step(animation, (f / fps) * 1000);
			if (history && f > 0 && f % checkpointStride === 0 && !history.has(f)) {
				evictOldest(history, maxFramesPerConfig);
				history.set(f, {...animation});
			}
		}

		if (frameClamped % 1 > 0) step(animation, (frameClamped / fps) * 1000);
	}

	evictOldest(requestedFrames, maxRequestedFrames);
	requestedFrames.set(cacheKey, animation);
	return animation;
}

const advanceCache: {[key: string]: AnimationNode} = {};

function advance({
	animation,
	now,
	config,
}: {
	animation: AnimationNode;
	now: number;
	config: SpringConfig;
}): AnimationNode {
	const {toValue, lastTimestamp, current, velocity} = animation;

	const deltaTime = Math.min(now - lastTimestamp, 64);

	if (config.damping <= 0) {
		throw new Error(
			'Spring damping must be greater than 0, otherwise the spring() animation will never end, causing an infinite loop.',
		);
	}

	const c = config.damping;
	const m = config.mass;
	const k = config.stiffness;

	const cacheKey = [
		toValue,
		lastTimestamp,
		current,
		velocity,
		c,
		m,
		k,
		now,
	].join('-');
	if (advanceCache[cacheKey]) {
		return advanceCache[cacheKey];
	}

	const v0 = -velocity;
	const x0 = toValue - current;

	const zeta = c / (2 * Math.sqrt(k * m)); // damping ratio
	const omega0 = Math.sqrt(k / m); // undamped angular frequency of the oscillator (rad/ms)
	const omega1 = omega0 * Math.sqrt(1 - zeta ** 2); // exponential decay

	const t = deltaTime / 1000;

	const sin1 = Math.sin(omega1 * t);
	const cos1 = Math.cos(omega1 * t);

	// under damped
	const underDampedEnvelope = Math.exp(-zeta * omega0 * t);
	const underDampedFrag1 =
		underDampedEnvelope *
		(sin1 * ((v0 + zeta * omega0 * x0) / omega1) + x0 * cos1);

	const underDampedPosition = toValue - underDampedFrag1;
	// This looks crazy -- it's actually just the derivative of the oscillation function
	const underDampedVelocity =
		zeta * omega0 * underDampedFrag1 -
		underDampedEnvelope *
			(cos1 * (v0 + zeta * omega0 * x0) - omega1 * x0 * sin1);

	// critically damped
	const criticallyDampedEnvelope = Math.exp(-omega0 * t);
	const criticallyDampedPosition =
		toValue - criticallyDampedEnvelope * (x0 + (v0 + omega0 * x0) * t);

	const criticallyDampedVelocity =
		criticallyDampedEnvelope *
		(v0 * (t * omega0 - 1) + t * x0 * omega0 * omega0);

	const animationNode: AnimationNode = {
		toValue,
		prevPosition: current,
		lastTimestamp: now,
		current: zeta < 1 ? underDampedPosition : criticallyDampedPosition,
		velocity: zeta < 1 ? underDampedVelocity : criticallyDampedVelocity,
	};
	advanceCache[cacheKey] = animationNode;
	return animationNode;
}

const calculationCache: {[key: string]: AnimationNode} = {};

export function springCalculation({
	frame,
	fps,
	config = {},
}: {
	frame: number;
	fps: number;
	config?: Partial<SpringConfig>;
}): AnimationNode {
	const from = 0;
	const to = 1;
	// An explicit `undefined` (e.g. a forwarded optional prop) must not
	// override the defaults, otherwise the physics turn into NaN
	const resolvedConfig: SpringConfig = {
		damping: config.damping ?? defaultSpringConfig.damping,
		mass: config.mass ?? defaultSpringConfig.mass,
		stiffness: config.stiffness ?? defaultSpringConfig.stiffness,
		overshootClamping:
			config.overshootClamping ?? defaultSpringConfig.overshootClamping,
	};
	const configKey = [
		fps,
		resolvedConfig.damping,
		resolvedConfig.mass,
		resolvedConfig.overshootClamping,
		resolvedConfig.stiffness,
	].join('-');
	// Keep legacy behavior for nonphysical parameters, including signed zero.
	if (
		fps > 0 &&
		Number.isFinite(fps) &&
		resolvedConfig.mass > 0 &&
		Number.isFinite(resolvedConfig.mass) &&
		resolvedConfig.stiffness > 0 &&
		Number.isFinite(resolvedConfig.stiffness) &&
		resolvedConfig.damping > 0 &&
		Number.isFinite(resolvedConfig.damping)
	) {
		return calculateFromIntegerCheckpoint(
			frame,
			fps,
			resolvedConfig,
			configKey,
		);
	}

	const cacheKey = `${frame}-${configKey}`;
	if (calculationCache[cacheKey]) {
		return calculationCache[cacheKey];
	}

	const frameClamped = Math.max(0, frame);
	// Only resume from an integer frame: fractional steps change the simulation.
	const previousFrame = Math.ceil(frameClamped) - 1;
	const previousAnimation =
		previousFrame >= 0
			? calculationCache[`${previousFrame}-${configKey}`]
			: undefined;
	let animation: AnimationNode = previousAnimation ?? {
		lastTimestamp: 0,
		current: from,
		toValue: to,
		velocity: 0,
		prevPosition: 0,
	};
	const unevenRest = frameClamped % 1;
	const startFrame = previousAnimation ? previousFrame + 1 : 0;
	for (let f = startFrame; f <= Math.floor(frameClamped); f++) {
		const time = (f / fps) * 1000;
		animation = advance({
			animation,
			now: time,
			config: resolvedConfig,
		});
	}

	if (unevenRest > 0) {
		animation = advance({
			animation,
			now: (frameClamped / fps) * 1000,
			config: resolvedConfig,
		});
	}

	calculationCache[cacheKey] = animation;
	return animation;
}
