import { Skeleton, SkeletonGroup } from "@/components/ui";

export function ListSkeleton() {
  return (
    <SkeletonGroup label="Loading the Bookmarks">
      {[0, 1, 2].map((row) => (
        <div key={row} className="bm-row">
          <Skeleton width="60%" height="1.1em" />
          <Skeleton width="35%" />
        </div>
      ))}
    </SkeletonGroup>
  );
}
