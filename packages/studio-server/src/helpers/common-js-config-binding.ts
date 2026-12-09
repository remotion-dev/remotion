import * as t from '@babel/types';

export const getCommonJsConfigBinding = ({id, init}: t.VariableDeclarator) => {
	const readsConfig =
		t.isMemberExpression(init, {computed: false}) &&
		t.isIdentifier(init.property, {name: 'Config'});
	const call = readsConfig ? init.object : init;
	if (
		!t.isCallExpression(call) ||
		!t.isIdentifier(call.callee, {name: 'require'}) ||
		call.arguments.length !== 1 ||
		!t.isStringLiteral(call.arguments[0], {value: '@remotion/cli/config'})
	) {
		return null;
	}

	if (readsConfig) {
		return t.isIdentifier(id) ? id.name : null;
	}

	if (t.isObjectPattern(id)) {
		for (const property of id.properties) {
			if (
				t.isObjectProperty(property, {computed: false}) &&
				t.isIdentifier(property.key, {name: 'Config'}) &&
				t.isIdentifier(property.value)
			) {
				return property.value.name;
			}
		}
	}

	return null;
};
