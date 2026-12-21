import { useMemo, useState } from "react";
import { UndoRow, type UndoableRemove } from "@/components/ui";
import { TripItemCard } from "./TripItemCard";
import type { PriceChange } from "@/utils/priceChange";
import type { GroceryItem, TripItem, TripStatus } from "@/stores/groceryStore";
import "./trip.css";

type SortOption = "name-asc" | "name-desc" | "price-asc" | "price-desc";
type ListItem = TripItem & { item?: GroceryItem };

const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: "name-asc", label: "A–Z" },
  { value: "name-desc", label: "Z–A" },
  { value: "price-asc", label: "$ Low" },
  { value: "price-desc", label: "$ High" },
];

function sortItems(items: ListItem[], option: SortOption | null): ListItem[] {
  if (!option) return items;
  return [...items].sort((a, b) => {
    switch (option) {
      case "name-asc":
        return (a.item?.name ?? "").localeCompare(b.item?.name ?? "");
      case "name-desc":
        return (b.item?.name ?? "").localeCompare(a.item?.name ?? "");
      case "price-asc":
        return (a.price ?? Infinity) - (b.price ?? Infinity);
      case "price-desc":
        return (b.price ?? -Infinity) - (a.price ?? -Infinity);
      default:
        return 0;
    }
  });
}

type TripItemListProps = {
  items: ListItem[];
  tripStatus: TripStatus;
  undo: UndoableRemove<string>;
  getLastPrice: (itemLocalId: string) => number | undefined;
  priceChanges: Map<string, PriceChange>;
  onPriceSave: (localId: string, text: string) => boolean;
  onQuantityChange: (localId: string, quantity: number) => void;
  onToggleChecked: (localId: string) => void;
  onEditItem: (item: GroceryItem, tripItem: ListItem) => void;
  onRemove: (localId: string, name: string) => void;
};

export function TripItemList({
  items,
  tripStatus,
  undo,
  getLastPrice,
  priceChanges,
  onPriceSave,
  onQuantityChange,
  onToggleChecked,
  onEditItem,
  onRemove,
}: Readonly<TripItemListProps>) {
  const [sortOption, setSortOption] = useState<SortOption | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const sorted = useMemo(() => sortItems(items, sortOption), [items, sortOption]);

  return (
    <>
      <fieldset className="trip-sort">
        <legend className="sr-only">Sort items</legend>
        {SORT_OPTIONS.map((opt) => (
          <button
            type="button"
            key={opt.value}
            aria-pressed={sortOption === opt.value}
            onClick={() => setSortOption(sortOption === opt.value ? null : opt.value)}
          >
            {opt.label}
          </button>
        ))}
      </fieldset>
      <div className="trip-items">
        {sorted.map((ti) =>
          undo.isPending(ti.localId) ? (
            <div className="trip-undo" key={ti.localId}>
              <UndoRow
                label={undo.pending.find((entry) => entry.key === ti.localId)?.label ?? "item"}
                onUndo={() => undo.undo(ti.localId)}
              />
            </div>
          ) : (
            <TripItemCard
              key={ti.localId}
              tripItem={ti}
              tripStatus={tripStatus}
              lastPrice={ti.item ? getLastPrice(ti.item.localId) : undefined}
              priceChange={priceChanges.get(ti.localId)}
              open={openId === ti.localId}
              onToggleOpen={(localId) => setOpenId(openId === localId ? null : localId)}
              onPriceSave={onPriceSave}
              onQuantityChange={onQuantityChange}
              onToggleChecked={onToggleChecked}
              onEditItem={(item) => onEditItem(item, ti)}
              onRemove={(localId, name) => {
                setOpenId(null);
                onRemove(localId, name);
              }}
            />
          ),
        )}
      </div>
    </>
  );
}
