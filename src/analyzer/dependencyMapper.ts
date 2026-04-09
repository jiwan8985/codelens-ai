import { StackInfo } from './stackDetector';

/**
 * Sanitize a string to a valid Mermaid node ID (alphanumeric + underscore).
 */
function toNodeId(name: string): string {
  return name.replace(/[^a-zA-Z0-9]/g, '_');
}

/**
 * Convert a StackInfo object into a Mermaid flowchart LR string.
 *
 * Example output:
 *   graph LR
 *     App["Application"]
 *     App --> Express["Express"]
 *     App --> PostgreSQL[("PostgreSQL")]
 *     App --> Axios["Axios"]
 *     App --> Stripe{"Stripe"}
 */
export function generateMermaidDiagram(stackInfo: StackInfo): string {
  const { databases, httpClients, frameworks, externalAPIs } = stackInfo;
  const total =
    databases.length + httpClients.length + frameworks.length + externalAPIs.length;

  if (total === 0) {
    return 'graph LR\n  App["No dependencies detected"]';
  }

  const lines: string[] = ['graph LR'];

  // Central app node
  lines.push('  App["Application"]');

  // Frameworks — rectangle nodes
  for (const fw of frameworks) {
    const id = toNodeId(fw);
    lines.push(`  App --> ${id}["${fw}"]`);
  }

  // Databases — cylinder nodes  ((...))
  for (const db of databases) {
    const id = toNodeId(db);
    lines.push(`  App --> ${id}[("${db}")]`);
  }

  // HTTP clients — rectangle nodes
  for (const client of httpClients) {
    const id = toNodeId(client);
    lines.push(`  App --> ${id}["${client}"]`);
  }

  // External APIs — diamond/rhombus nodes  {...}
  for (const api of externalAPIs) {
    const id = toNodeId(api);
    lines.push(`  App --> ${id}{"${api}"}`);
  }

  return lines.join('\n');
}
