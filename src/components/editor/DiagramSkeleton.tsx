import { Skeleton, SkeletonGroup } from "@/components/ui";

const TOOL_COUNT = 9;

export function DiagramSkeleton() {
  return (
    <div className="diagram-dialog" role="dialog" aria-modal="true" aria-label="Diagram">
      <SkeletonGroup label="Loading the diagram editor" className="diagram-skeleton">
        <div className="diagram-dialog-bar">
          <Skeleton height={44} />
          <Skeleton width={84} height={36} />
          <Skeleton width={70} height={36} />
        </div>
        <div className="diagram-dialog-canvas">
          <Skeleton className="diagram-skeleton-menu" />
          <div className="diagram-skeleton-tools">
            {Array.from({ length: TOOL_COUNT }, (_, index) => (
              <Skeleton key={`tool-${String(index)}`} />
            ))}
          </div>
        </div>
      </SkeletonGroup>
    </div>
  );
}

export function EditorSkeleton() {
  return (
    <SkeletonGroup label="Loading the editor" className="rich-editor-loading">
      <div className="ui-skeleton-lines">
        <Skeleton width="72%" />
        <Skeleton width="48%" />
      </div>
    </SkeletonGroup>
  );
}
