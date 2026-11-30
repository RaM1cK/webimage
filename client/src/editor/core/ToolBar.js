/**
 * ToolBar - composition of tools for a specific canvas type.
 */
export default class ToolBar {
  constructor(tools = []) {
    this.tools = tools;
  }

  getTools() {
    return this.tools;
  }
}
