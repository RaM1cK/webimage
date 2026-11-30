import { createObjectActions } from './svgEditorObjectActions';
import { createElementActions } from './svgEditorElementActions';
import { createFileActions } from './svgEditorFileActions';

export function createEditorActions(ctx) {
  return { ...createObjectActions(ctx), ...createElementActions(ctx), ...createFileActions(ctx) };
}
