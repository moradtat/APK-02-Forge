import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const workflowDirectory = path.resolve(__dirname, '../workflows');
const files = readdirSync(workflowDirectory).filter((file) => file.endsWith('.yml'));

describe('workflow templates', () => {
  it('contains a template for every project type', () => {
    expect(files).toHaveLength(7);
  });

  it.each(files)('%s declares dispatch inputs and uploads artifacts', (file) => {
    const workflow = readFileSync(path.join(workflowDirectory, file), 'utf8');
    expect(workflow).toContain('workflow_dispatch:');
    expect(workflow).toContain('project_type:');
    expect(workflow).toContain('build_type:');
    expect(workflow).toContain('actions/checkout@v4');
    expect(workflow).toContain('actions/upload-artifact@v4');
    expect(workflow).toContain('if: always()');
  });
});
