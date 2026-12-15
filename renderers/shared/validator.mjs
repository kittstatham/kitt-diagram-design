import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const schemasDir = path.resolve(__dirname, '../../schemas');

const schemaCache = new Map();

function loadSchema(fileName) {
  if (schemaCache.has(fileName)) return schemaCache.get(fileName);
  const fullPath = path.join(schemasDir, fileName);
  const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  schemaCache.set(fileName, parsed);
  return parsed;
}

function resolveRef(ref, rootSchema) {
  const [filePart, pointerPart] = ref.split('#');
  const targetDoc = filePart ? loadSchema(path.basename(filePart)) : rootSchema;
  if (!pointerPart || pointerPart === '/') return { schema: targetDoc, root: targetDoc };
  const segs = pointerPart.split('/').slice(1).map((s) => s.replace(/~1/g, '/').replace(/~0/g, '~'));
  let cur = targetDoc;
  for (const seg of segs) {
    if (cur == null || typeof cur !== 'object' || !Object.hasOwn(cur, seg)) {
      throw new Error(`Cannot resolve $ref "${ref}"`);
    }
    cur = cur[seg];
  }
  if (!cur) throw new Error(`Cannot resolve $ref "${ref}"`);
  return { schema: cur, root: targetDoc };
}

function annotatePath(instancePath, rootData) {
  if (!instancePath) return '/';
  let node = rootData;
  let hint = null;
  for (const seg of instancePath.split('/').slice(1)) {
    if (node == null || typeof node !== 'object') break;
    const key = /^\d+$/.test(seg) ? Number(seg) : seg;
    if (!Object.hasOwn(node, key)) break;
    node = node[key];
    if (node && typeof node === 'object' && !Array.isArray(node)) {
      const tag = Object.hasOwn(node, 'id') ? node.id : (Object.hasOwn(node, 'label') ? node.label : null);
      if (tag != null && tag !== '') hint = String(tag);
    }
  }
  return hint != null ? `${instancePath} (id/label: ${JSON.stringify(hint)})` : instancePath;
}

function checkType(val, expected) {
  switch (expected) {
    case 'object': return val !== null && typeof val === 'object' && !Array.isArray(val);
    case 'array': return Array.isArray(val);
    case 'string': return typeof val === 'string';
    case 'number': return typeof val === 'number' && Number.isFinite(val);
    case 'integer': return typeof val === 'number' && Number.isInteger(val);
    case 'boolean': return typeof val === 'boolean';
    default: return true;
  }
}

function validateNode(schema, value, instancePath, rootSchema, rootData, errors) {
  if (schema.$ref) {
    const resolved = resolveRef(schema.$ref, rootSchema);
    validateNode(resolved.schema, value, instancePath, resolved.root, rootData, errors);
    return;
  }

  if (schema.type && !checkType(value, schema.type)) {
    errors.push({ path: instancePath, message: `must be ${schema.type}` });
    return;
  }

  if (Object.hasOwn(schema, 'const') && value !== schema.const) {
    errors.push({ path: instancePath, message: `must be equal to constant ${JSON.stringify(schema.const)}` });
  }

  if (schema.enum && !schema.enum.includes(value)) {
    errors.push({ path: instancePath, message: `must be one of ${JSON.stringify(schema.enum)}` });
  }

  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      errors.push({ path: instancePath, message: `must NOT have fewer than ${schema.minLength} characters` });
    }
    if (schema.pattern) {
      const re = new RegExp(schema.pattern);
      if (!re.test(value)) {
        errors.push({ path: instancePath, message: `must match pattern "${schema.pattern}"` });
      }
    }
  }

  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) {
      errors.push({ path: instancePath, message: `must be >= ${schema.minimum}` });
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      errors.push({ path: instancePath, message: `must be <= ${schema.maximum}` });
    }
  }

  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      errors.push({ path: instancePath, message: `must NOT have fewer than ${schema.minItems} items` });
    }
    if (schema.maxItems !== undefined && value.length > schema.maxItems) {
      errors.push({ path: instancePath, message: `must NOT have more than ${schema.maxItems} items` });
    }
    if (Array.isArray(schema.prefixItems)) {
      for (let i = 0; i < Math.min(value.length, schema.prefixItems.length); i += 1) {
        validateNode(schema.prefixItems[i], value[i], `${instancePath}/${i}`, rootSchema, rootData, errors);
      }
      if (schema.items === false && value.length > schema.prefixItems.length) {
        errors.push({ path: instancePath, message: `must NOT have more than ${schema.prefixItems.length} items` });
      }
    } else if (schema.items && typeof schema.items === 'object') {
      for (let i = 0; i < value.length; i += 1) {
        validateNode(schema.items, value[i], `${instancePath}/${i}`, rootSchema, rootData, errors);
      }
    }
  }

  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const props = schema.properties || {};
    if (Array.isArray(schema.required)) {
      for (const req of schema.required) {
        if (!Object.hasOwn(value, req) || value[req] === undefined) {
          errors.push({ path: instancePath, message: `must have required property '${req}'` });
        }
      }
    }
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(value)) {
        if (!Object.hasOwn(props, key)) {
          errors.push({
            path: instancePath,
            message: `must NOT have additional properties {"additionalProperty":${JSON.stringify(key)}}`,
          });
        }
      }
    }
    for (const [key, propSchema] of Object.entries(props)) {
      if (Object.hasOwn(value, key) && value[key] !== undefined) {
        validateNode(propSchema, value[key], `${instancePath}/${key}`, rootSchema, rootData, errors);
      }
    }
  }
}

export function validateSchema(diagramType, data) {
  const allowed = ['architecture', 'workflow', 'sequence', 'dataflow', 'lifecycle'];
  if (!allowed.includes(diagramType)) {
    throw new Error(`validateSchema: unknown diagram type "${diagramType}"`);
  }
  const rootSchema = loadSchema(`${diagramType}.schema.json`);
  const errors = [];
  validateNode(rootSchema, data, '', rootSchema, data, errors);
  if (errors.length > 0) {
    const formatted = errors
      .map((e) => `  ${annotatePath(e.path, data)} ${e.message}`)
      .join('\n');
    throw new Error(`${diagramType} schema validation failed:\n${formatted}`);
  }
}
