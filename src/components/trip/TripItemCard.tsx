import { useState } from "react";
import { ChevronDown, Pencil } from "@/components/ui/icons";
import { Button, Checkbox, HoldToRemove, Input } from "@/components/ui";
import { QuantityControl } from "@/components/QuantityControl";
import { formatPriceChange, type PriceChange } from "@/utils/priceChange";
import { isImeComposing } from "@/utils/isImeComposing";
import type { TripStatus, GroceryItem, TripItem } from "@/stores/groceryStore";
import "./trip.css";

interface TripItemCardProps {
  tripItem: TripItem & { item?: GroceryItem };
  tripStatus: TripStatus;
  lastPrice?: number;
  priceChange?: PriceChange | undefined;
  open: boolean;
  onToggleOpen: (localId: string) => void;
  onPriceSave: (localId: string, text: string) => boolean;
  onQuantityChange: (localId: string, quantity: number) => void;
  onToggleChecked: (localId: string) => void;
  onEditItem: (item: GroceryItem) => void;
  onRemove: (localId: string, name: string) => void;
}

export function TripItemCard({
  tripItem: ti,
  tripStatus,
  lastPrice,
  priceChange,
  open,
  onToggleOpen,
  onPriceSave,
  onQuantityChange,
  onToggleChecked,
  onEditItem,
  onRemove,
}: Readonly<TripItemCardProps>) {
  const itemName = ti.item?.name ?? "Unknown";
  const itemUnit = ti.item?.unit ?? "each";
  const isWeightBased = ti.item?.pricingType === "weight";
  const lineTotal = ti.price !== undefined ? ti.quantity * ti.price : undefined;
  const plural = isWeightBased || ti.quantity === 1 ? "" : "s";
  const drawerId = `trip-item-${ti.localId}`;

  return (
    <div className={`trip-item${open ? " open" : ""}${ti.checked ? " checked" : ""}`}>
      <div className="line">
        <Checkbox
          checked={ti.checked}
          onChange={() => onToggleChecked(ti.localId)}
          label={`${ti.checked ? "Uncheck" : "Check"} ${itemName}`}
        />
        <button
          type="button"
          className="hit"
          aria-expanded={open}
          aria-controls={drawerId}
          onClick={() => onToggleOpen(ti.localId)}
        >
          <span className="name">
            {ti.item?.emoji && <span className="emoji">{ti.item.emoji}</span>}
            {itemName}
            {lastPrice !== undefined && ti.price === undefined && (
              <span className="note">
                last ${lastPrice.toFixed(2)}/{itemUnit}
              </span>
            )}
          </span>
          <span className="qty">
            {isWeightBased ? ti.quantity.toFixed(1) : ti.quantity} {itemUnit}
            {plural}
          </span>
          <span className="total">{lineTotal !== undefined ? `$${lineTotal.toFixed(2)}` : "no price"}</span>
          <ChevronDown className="chev" aria-hidden />
        </button>
      </div>
      {priceChange && (
        <p className="price-change">
          {formatPriceChange(priceChange)}
          {priceChange.kind !== "new" && ` · was $${priceChange.last.toFixed(2)}`}
        </p>
      )}

      {open && (
        <ItemDrawer
          id={drawerId}
          tripItem={ti}
          tripStatus={tripStatus}
          onPriceSave={onPriceSave}
          onQuantityChange={onQuantityChange}
          onEditItem={onEditItem}
          onClose={() => onToggleOpen(ti.localId)}
          onRemove={onRemove}
        />
      )}
    </div>
  );
}

type ItemDrawerProps = Pick<
  TripItemCardProps,
  "tripItem" | "tripStatus" | "onPriceSave" | "onQuantityChange" | "onEditItem" | "onRemove"
> & { id: string; onClose: () => void };

function ItemDrawer({
  id,
  tripItem: ti,
  tripStatus,
  onPriceSave,
  onQuantityChange,
  onEditItem,
  onClose,
  onRemove,
}: Readonly<ItemDrawerProps>) {
  const itemName = ti.item?.name ?? "Unknown";
  const itemUnit = ti.item?.unit ?? "each";
  const isWeightBased = ti.item?.pricingType === "weight";
  const item = ti.item;

  return (
    <div className="trip-drawer" id={id}>
      <div className="fields">
        <div className="field">
          <span className="ui-label">{isWeightBased ? `Weight (${itemUnit})` : `Quantity (${itemUnit})`}</span>
          <QuantityControl
            value={ti.quantity}
            onChange={(value) => onQuantityChange(ti.localId, value)}
            step={isWeightBased ? 0.1 : 1}
            min={isWeightBased ? 0.1 : 1}
            formatValue={(value) => (isWeightBased ? value.toFixed(1) : String(value))}
            label={itemName}
          />
        </div>
        <div className="field price-field">
          <span className="ui-label">Price per {itemUnit}</span>
          {tripStatus === "completed" ? (
            <span className="price-read">{ti.price !== undefined ? `$${ti.price.toFixed(2)}` : "none"}</span>
          ) : (
            <PriceInput
              key={ti.price ?? "none"}
              price={ti.price}
              name={itemName}
              onSave={(text) => onPriceSave(ti.localId, text)}
            />
          )}
        </div>
      </div>
      <div className="actions">
        {item && (
          <Button variant="outline" icon={Pencil} onClick={() => onEditItem(item)}>
            Edit details
          </Button>
        )}
        <Button variant="secondary" onClick={onClose}>
          Done
        </Button>
      </div>
      <HoldToRemove name={itemName} onRemove={() => onRemove(ti.localId, itemName)} />
    </div>
  );
}

interface PriceInputProps {
  price?: number;
  name: string;
  onSave: (text: string) => boolean;
}

function PriceInput({ price, name, onSave }: Readonly<PriceInputProps>) {
  const initial = price !== undefined ? price.toString() : "";
  const [text, setText] = useState(initial);
  const [invalid, setInvalid] = useState(false);

  const save = () => {
    if (text.trim() === initial) return;
    const saved = onSave(text);
    setInvalid(!saved);
    if (!saved) setText(initial);
  };

  return (
    <Input
      value={text}
      invalid={invalid}
      inputMode="decimal"
      placeholder="0.00"
      aria-label={`Price of ${name}`}
      onChange={(event) => {
        setText(event.target.value);
        setInvalid(false);
      }}
      onBlur={save}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !isImeComposing(event)) event.currentTarget.blur();
      }}
    />
  );
}
