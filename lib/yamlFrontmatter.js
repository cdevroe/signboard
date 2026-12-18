// Try the closing fence before consuming any YAML. With an empty header,
// later Markdown dividers must stay in the body.
const YAML_FRONTMATTER_REGEX = /^---[ \t]*\r?\n(?:([\s\S]*?)\r?\n)??---[ \t]*(?:\r?\n|$)/;

module.exports = { YAML_FRONTMATTER_REGEX };
