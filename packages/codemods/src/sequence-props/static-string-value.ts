import type {Node} from '@babel/types';

export const getStaticStringValue = (node: Node | null): string | null => {
	if (node?.type === 'StringLiteral') {
		return node.value;
	}

	if (node?.type === 'TemplateLiteral' && node.expressions.length === 0) {
		return node.quasis[0].value.cooked ?? null;
	}

	return null;
};
