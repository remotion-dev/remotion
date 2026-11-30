import { findVariable, importedName, resolveExpression, staticString } from "./ast.mjs";

// Interactive SVG shapes have no children control.
const shapeLayers = new Set(["Circle", "Ellipse", "G", "Line", "Path", "Rect", "Svg"]);
const hiddenTags = new Set(["title", "desc", "metadata", "script", "style"]);
const schemaFragments = { childrenSchema: "children", captionsSchema: "captions" };
// Punctuation and symbols alone are treated as decoration.
const visible = /[\p{L}\p{N}]/u;

export default {
  meta: {
    type: "suggestion",
    docs: {
      description: "Keep the text of an Element editable in Studio.",
      url: "https://www.remotion.dev/docs/elements/creating#expose-layers-with-interactive",
    },
    schema: [],
    messages: {
      plain:
        "Studio cannot edit this text. Write it as the only child of a named Interactive node such as <Interactive.Div>, or pass it as a prop that Interactive.create() exposes.",
      mixed:
        "Studio cannot edit text that has siblings, including JSX comments. Make it the only child of its own Interactive node.",
      constant:
        "Write this text inline. Studio cannot edit text that comes from a constant or template literal.",
      prop: "Add `{{key}}` to the schema of Interactive.create(). Text passed as a prop is only editable in Studio if the schema exposes it.",
    },
  },
  create(context) {
    const { sourceCode } = context;
    // The Element's components, each with the schema that Interactive.create() gives it.
    const components = new Map();
    const nodes = [];
    let unknownComponent = false;

    const addComponent = (expression, schema) => {
      let node = resolveExpression(expression, sourceCode);
      if (node?.type === "Identifier") {
        const definition = findVariable(node, sourceCode)?.defs[0];
        if (definition?.type === "FunctionName") node = definition.node;
      }

      if (!node?.type.includes("Function")) return false;
      const entry = components.get(node) ?? { keys: new Set(), unknown: false };
      components.set(node, entry);
      if (schema) addSchema(schema, entry);
      return true;
    };

    const addSchema = (expression, entry) => {
      const node = resolveExpression(expression, sourceCode);
      if (node?.type !== "ObjectExpression") {
        entry.unknown = true;
        return;
      }

      for (const property of node.properties) {
        if (property.type === "Property") {
          const key = property.computed
            ? staticString(property.key, sourceCode)
            : (property.key.name ?? property.key.value);
          if (key === null) entry.unknown = true;
          else entry.keys.add(String(key));
          continue;
        }

        const imported = importedName(property.argument, sourceCode);
        if (imported?.source !== "remotion") addSchema(property.argument, entry);
        else if (schemaFragments[imported.name[1]]) {
          entry.keys.add(schemaFragments[imported.name[1]]);
        }
      }
    };

    // Lists everything that can end up as text: {key: null} for static text and
    // {key, schema} for a prop of the Element. Computed values and data are left out.
    const textSources = (expression, seen = new Set()) => {
      const members = [];
      let node = expression;
      while (node && !seen.has(node)) {
        seen.add(node);
        node = resolveExpression(node, sourceCode);
        if (node?.type === "ChainExpression") node = node.expression;
        else if (node?.type === "CallExpression" && node.callee.type === "MemberExpression") {
          node = node.callee;
        } else if (node?.type === "MemberExpression" && !node.computed) {
          members.unshift(node.property.name);
          node = node.object;
        } else break;
      }

      if (!node) return [];
      // Mapping over a list renders data, but mapping over split text renders text.
      if (members.some((name) => /^(?:flatMap|map)$/.test(name)) && !members.includes("split")) {
        return [];
      }

      const text = staticString(node, sourceCode);
      if (text !== null) return visible.test(text) ? [{ key: null }] : [];
      if (node.type === "TemplateLiteral") {
        return [
          ...(node.quasis.some((quasi) => visible.test(quasi.value.raw)) ? [{ key: null }] : []),
          ...node.expressions.flatMap((part) => textSources(part, seen)),
        ];
      }

      if (node.type === "ConditionalExpression") {
        return [...textSources(node.consequent, seen), ...textSources(node.alternate, seen)];
      }

      if (node.type === "LogicalExpression" || node.type === "BinaryExpression") {
        if (node.type === "BinaryExpression" && node.operator !== "+") return [];
        return [
          ...(node.operator === "&&" ? [] : textSources(node.left, seen)),
          ...textSources(node.right, seen),
        ];
      }

      if (node.type !== "Identifier") return [];
      const definition = findVariable(node, sourceCode)?.defs[0];
      const schema = definition?.type === "Parameter" ? components.get(definition.node) : null;
      if (!schema) return [];
      const props = definition.node.params[0];
      if (props === definition.name) return members[0] ? [{ key: members[0], schema }] : [];
      const property =
        definition.name.parent.type === "AssignmentPattern"
          ? definition.name.parent.parent
          : definition.name.parent;
      if (property.type !== "Property" || property.parent !== props) return [];
      return [{ key: String(property.key.name ?? property.key.value), schema }];
    };

    const check = (node) => {
      let editable = false;
      if (node.type === "JSXElement") {
        const tag = node.openingElement.name;
        const imported = importedName(tag, sourceCode);
        if (imported?.source === "remotion") {
          editable =
            imported.name.join(".") === "AbsoluteFill" ||
            (imported.name.length === 2 &&
              imported.name[0] === "Interactive" &&
              !shapeLayers.has(imported.name[1]));
        } else if (
          // Other components decide themselves how they render their children.
          tag.type !== "JSXIdentifier" ||
          !/^[a-z]/.test(tag.name) ||
          hiddenTags.has(tag.name)
        ) {
          return;
        }
      }

      // Studio only ignores whitespace, so a JSX comment counts as a sibling.
      const children = node.children.filter(
        (child) => child.type !== "JSXText" || child.value.trim() !== "",
      );
      for (const child of children) {
        if (child.type !== "JSXText" && child.type !== "JSXExpressionContainer") continue;
        const sources =
          child.type === "JSXText"
            ? visible.test(child.value)
              ? [{ key: null }]
              : []
            : textSources(child.expression);
        const props = sources.filter((source) => source.key !== null);
        // A component or schema that cannot be read statically may expose any prop.
        const missing = unknownComponent
          ? []
          : props.filter(({ key, schema }) => !schema.unknown && !schema.keys.has(key));
        for (const key of new Set(missing.map((source) => source.key))) {
          context.report({ node: child, messageId: "prop", data: { key } });
        }

        // Static text around a prop is formatting of text that the schema controls.
        if (props.length > 0 || sources.length === 0) continue;
        if (!editable) {
          context.report({ node: child, messageId: "plain" });
        } else if (children.length > 1) {
          context.report({ node: child, messageId: "mixed" });
        } else if (child.type !== "JSXText" && child.expression.type !== "Literal") {
          context.report({ node: child, messageId: "constant" });
        }
      }
    };

    return {
      Program(program) {
        for (const statement of program.body) {
          if (statement.type === "ExportDefaultDeclaration") {
            addComponent(statement.declaration, null);
          }

          if (statement.type !== "ExportNamedDeclaration") continue;
          for (const specifier of statement.source ? [] : statement.specifiers) {
            addComponent(specifier.local, null);
          }

          if (statement.declaration?.type === "FunctionDeclaration") {
            addComponent(statement.declaration, null);
          }

          for (const declarator of statement.declaration?.declarations ?? []) {
            addComponent(declarator.init, null);
          }
        }
      },
      CallExpression(node) {
        const imported = importedName(node.callee, sourceCode);
        if (imported?.source !== "remotion" || imported.name.join(".") !== "Interactive.create") {
          return;
        }

        const options = resolveExpression(node.arguments[0], sourceCode);
        const find = (name) =>
          options?.type === "ObjectExpression" &&
          options.properties.every((property) => property.type === "Property") &&
          options.properties.find((property) => property.key.name === name);
        const component = find("Component");
        if (!component || !addComponent(component.value, find("schema")?.value ?? null)) {
          unknownComponent = true;
        }
      },
      JSXElement: (node) => nodes.push(node),
      JSXFragment: (node) => nodes.push(node),
      // Interactive.create() usually follows the component it wraps, so the text
      // is checked once every component and schema of the file is known.
      "Program:exit"() {
        nodes.forEach(check);
      },
    };
  },
};
