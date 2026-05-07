import type { ReactNode } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { Eye, EyeOff, GripVertical, RotateCcw } from 'lucide-react';
import { useLayoutStore } from '../../store/layoutStore';

export interface CustomizableWidget {
  id: string;
  title: string;
  className?: string;
  render: ReactNode;
}

const mergeOrder = (storedOrder: string[] | undefined, widgetIds: string[]): string[] => {
  const known = new Set(widgetIds);
  const stored = (storedOrder ?? []).filter((id) => known.has(id));
  const missing = widgetIds.filter((id) => !stored.includes(id));
  return [...stored, ...missing];
};

export default function CustomizableWidgetGrid({
  pageId,
  widgets,
  gridClassName = 'grid grid-cols-4 gap-4'
}: {
  pageId: string;
  widgets: CustomizableWidget[];
  gridClassName?: string;
}) {
  const hydrate = useLayoutStore((state) => state.hydrate);
  const pages = useLayoutStore((state) => state.pages);
  const setWidgetOrder = useLayoutStore((state) => state.setWidgetOrder);
  const hideWidget = useLayoutStore((state) => state.hideWidget);
  const showWidget = useLayoutStore((state) => state.showWidget);
  const resetPage = useLayoutStore((state) => state.resetPage);
  const [draggedId, setDraggedId] = useState<string>();
  const [dragOverId, setDragOverId] = useState<string>();

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const widgetIds = useMemo(() => widgets.map((widget) => widget.id), [widgets]);
  const widgetById = useMemo(() => new Map(widgets.map((widget) => [widget.id, widget])), [widgets]);
  const page = pages[pageId];
  const orderedIds = useMemo(() => mergeOrder(page?.order, widgetIds), [page?.order, widgetIds]);
  const hiddenIds = useMemo(() => new Set(page?.hidden ?? []), [page?.hidden]);
  const visibleWidgets = orderedIds
    .filter((id) => !hiddenIds.has(id))
    .map((id) => widgetById.get(id))
    .filter((widget): widget is CustomizableWidget => Boolean(widget));
  const hiddenWidgets = orderedIds
    .filter((id) => hiddenIds.has(id))
    .map((id) => widgetById.get(id))
    .filter((widget): widget is CustomizableWidget => Boolean(widget));

  const commitDrop = (targetId: string) => {
    if (!draggedId || draggedId === targetId) return;

    const visibleIds = visibleWidgets.map((widget) => widget.id);
    const nextVisible = visibleIds.filter((id) => id !== draggedId);
    const targetIndex = nextVisible.indexOf(targetId);
    nextVisible.splice(targetIndex < 0 ? nextVisible.length : targetIndex, 0, draggedId);

    const hiddenTail = orderedIds.filter((id) => hiddenIds.has(id));
    void setWidgetOrder(pageId, [...nextVisible, ...hiddenTail]);
  };

  return (
    <div className="space-y-4">
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="metric-label">Layout</span>
          {hiddenWidgets.length === 0 ? (
            <span className="text-slate-500">Drag panels by the handle. Hide with the eye button.</span>
          ) : (
            <>
              <span className="text-slate-500">Hidden</span>
              {hiddenWidgets.map((widget) => (
                <button
                  key={widget.id}
                  onClick={() => void showWidget(pageId, widget.id)}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-radar-blue/25 bg-radar-blue/10 px-2 font-semibold text-radar-blue"
                  title={`Show ${widget.title}`}
                >
                  <Eye size={12} />
                  {widget.title}
                </button>
              ))}
            </>
          )}
        </div>
        <button
          onClick={() => void resetPage(pageId)}
          className="inline-flex h-7 items-center gap-1 rounded-md border border-white/10 bg-black/20 px-2 font-semibold text-slate-300 transition hover:border-radar-green/30 hover:text-radar-green"
          title="Reset page layout"
        >
          <RotateCcw size={12} />
          Reset
        </button>
      </div>

      <div className={gridClassName}>
        {visibleWidgets.map((widget) => {
          const dragging = draggedId === widget.id;
          const over = dragOverId === widget.id && draggedId !== widget.id;
          return (
            <div
              key={widget.id}
              onDragOver={(event) => {
                event.preventDefault();
                setDragOverId(widget.id);
              }}
              onDragLeave={() => setDragOverId(undefined)}
              onDrop={(event) => {
                event.preventDefault();
                commitDrop(widget.id);
                setDraggedId(undefined);
                setDragOverId(undefined);
              }}
              className={`group relative min-w-0 transition ${widget.className ?? ''} ${
                dragging ? 'opacity-45' : ''
              } ${over ? 'rounded-lg outline outline-2 outline-radar-blue/50' : ''}`}
            >
              <div className="absolute -right-2 -top-2 z-20 flex items-center gap-1 opacity-0 transition group-hover:opacity-100">
                <button
                  type="button"
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('text/plain', widget.id);
                    setDraggedId(widget.id);
                  }}
                  onDragEnd={() => {
                    setDraggedId(undefined);
                    setDragOverId(undefined);
                  }}
                  className="grid h-7 w-7 cursor-grab place-items-center rounded-md border border-radar-blue/35 bg-radar-panel text-radar-blue shadow-neon active:cursor-grabbing"
                  title={`Drag ${widget.title}`}
                >
                  <GripVertical size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => void hideWidget(pageId, widget.id)}
                  className="grid h-7 w-7 place-items-center rounded-md border border-radar-red/35 bg-radar-panel text-radar-red shadow-neon"
                  title={`Hide ${widget.title}`}
                >
                  <EyeOff size={14} />
                </button>
              </div>
              {widget.render}
            </div>
          );
        })}
      </div>
    </div>
  );
}
