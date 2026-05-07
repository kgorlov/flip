export interface WidgetLayoutPage {
  order: string[];
  hidden: string[];
}

export interface WidgetLayoutState {
  pages: Record<string, WidgetLayoutPage>;
}
