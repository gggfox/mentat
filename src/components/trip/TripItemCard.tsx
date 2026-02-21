import { CheckCircle2, Circle, XCircle } from "lucide-react";
import { useTheme } from "@/context/ThemeContext";
import type { TripStatus, GroceryItem, TripItem } from "@/stores/groceryStore";
import { QuantityControl } from "@/components/QuantityControl";

interface TripItemCardProps {
  tripItem: TripItem & { item?: GroceryItem };
  tripStatus: TripStatus;
  lastPrice?: number;
  editingPriceId: string | null;
  editingPriceValue: string;
  onEditPriceStart: (localId: string, currentPrice?: number) => void;
  onEditPriceChange: (value: string) => void;
  onPriceSave: (localId: string) => void;
  onToggleChecked: (localId: string) => void;
  onQuantityChange: (localId: string, newQuantity: number) => void;
  onRemove: (localId: string, name: string) => void;
  onEditItem: (item: GroceryItem) => void;
}

export function TripItemCard({
  tripItem: ti,
  tripStatus,
  lastPrice,
  editingPriceId,
  editingPriceValue,
  onEditPriceStart,
  onEditPriceChange,
  onPriceSave,
  onToggleChecked,
  onQuantityChange,
  onRemove,
  onEditItem,
}: Readonly<TripItemCardProps>) {
  const { colors } = useTheme();

  const itemName = ti.item?.name ?? "Unknown";
  const itemEmoji = ti.item?.emoji;
  const itemUnit = ti.item?.unit ?? "each";
  const isWeightBased = ti.item?.pricingType === "weight";
  const lineTotal =
    ti.price !== undefined ? ti.quantity * ti.price : undefined;

  return (
    <div
      onClick={() => {
        if (ti.item) onEditItem(ti.item);
      }}
      style={{
        background: colors.card,
        borderRadius: 12,
        padding: 14,
        marginBottom: 10,
        opacity: ti.checked ? 0.6 : 1,
        borderLeft: `3px solid ${
          ti.checked
            ? "#22c55e"
            : ti.price !== undefined
              ? colors.accent
              : colors.border
        }`,
        display: "flex",
        alignItems: "center",
        cursor: "pointer",
      }}
    >
      {tripStatus !== "planning" && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onToggleChecked(ti.localId);
          }}
          style={{ marginRight: 10, display: "flex" }}
        >
          {ti.checked ? (
            <CheckCircle2 size={24} color="#22c55e" />
          ) : (
            <Circle size={24} color={colors.disabled} />
          )}
        </button>
      )}

      {itemEmoji && (
        <span style={{ fontSize: 28, marginRight: 10 }}>{itemEmoji}</span>
      )}

      <div style={{ flex: 1 }}>
        <span
          style={{
            fontSize: 16,
            fontWeight: 600,
            color: colors.text,
            textDecoration: ti.checked ? "line-through" : "none",
          }}
        >
          {itemName}
        </span>
        <p
          style={{ fontSize: 13, color: colors.textSecondary, marginTop: 2 }}
        >
          {ti.quantity} {itemUnit}
          {isWeightBased ? "" : ti.quantity !== 1 ? "s" : ""}
          {lastPrice !== undefined &&
            ti.price === undefined &&
            ` · last $${lastPrice.toFixed(2)}/${itemUnit}`}
        </p>
      </div>

      {tripStatus === "planning" && (
        <div
          style={{ marginRight: 8 }}
          onClick={(e) => e.stopPropagation()}
        >
          <QuantityControl
            value={ti.quantity}
            onChange={(newQty) => onQuantityChange(ti.localId, newQty)}
            step={isWeightBased ? 0.5 : 1}
            min={0.1}
            formatValue={(v) => (isWeightBased ? v.toFixed(1) : String(v))}
          />
        </div>
      )}

      {tripStatus === "shopping" && (
        <div onClick={(e) => e.stopPropagation()}>
          <PriceCell
            tripItemId={ti.localId}
            price={ti.price}
            quantity={ti.quantity}
            itemUnit={itemUnit}
            isWeightBased={isWeightBased}
            lineTotal={lineTotal}
            editingPriceId={editingPriceId}
            editingPriceValue={editingPriceValue}
            onEditStart={onEditPriceStart}
            onEditChange={onEditPriceChange}
            onSave={onPriceSave}
          />
        </div>
      )}

      {tripStatus === "completed" && lineTotal !== undefined && (
        <div style={{ textAlign: "right" }}>
          <span
            style={{
              fontSize: 16,
              fontWeight: 700,
              color: colors.accent,
            }}
          >
            ${lineTotal.toFixed(2)}
          </span>
          {ti.price !== undefined &&
            (isWeightBased || ti.quantity > 1) && (
              <p
                style={{
                  fontSize: 12,
                  color: colors.textSecondary,
                  marginTop: 1,
                }}
              >
                {isWeightBased ? ti.quantity.toFixed(1) : ti.quantity} x $
                {ti.price.toFixed(2)}/{itemUnit}
              </p>
            )}
        </div>
      )}

      {tripStatus === "planning" && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onRemove(ti.localId, itemName);
          }}
          style={{ marginLeft: 4, display: "flex" }}
        >
          <XCircle size={22} color={colors.disabled} />
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// PriceCell
// ---------------------------------------------------------------------------

interface PriceCellProps {
  tripItemId: string;
  price?: number;
  quantity: number;
  itemUnit: string;
  isWeightBased: boolean;
  lineTotal?: number;
  editingPriceId: string | null;
  editingPriceValue: string;
  onEditStart: (localId: string, currentPrice?: number) => void;
  onEditChange: (value: string) => void;
  onSave: (localId: string) => void;
}

function PriceCell({
  tripItemId,
  price,
  quantity,
  itemUnit,
  isWeightBased,
  lineTotal,
  editingPriceId,
  editingPriceValue,
  onEditStart,
  onEditChange,
  onSave,
}: Readonly<PriceCellProps>) {
  const { colors } = useTheme();

  if (editingPriceId === tripItemId) {
    return (
      <div style={{ textAlign: "right" }}>
        <input
          value={editingPriceValue}
          onChange={(e) => onEditChange(e.target.value)}
          onBlur={() => onSave(tripItemId)}
          onKeyDown={(e) => {
            if (e.key === "Enter") onSave(tripItemId);
          }}
          inputMode="decimal"
          autoFocus
          placeholder={`per ${itemUnit}`}
          style={{
            background: colors.background,
            borderRadius: 8,
            padding: "6px 10px",
            fontSize: 16,
            fontWeight: 700,
            color: colors.accent,
            width: 80,
            textAlign: "right",
            border: `1px solid ${colors.accent}`,
            outline: "none",
          }}
        />
      </div>
    );
  }

  return (
    <div style={{ textAlign: "right" }}>
      <button onClick={() => onEditStart(tripItemId, price)}>
        {price !== undefined ? (
          <div style={{ textAlign: "right" }}>
            <span
              style={{
                fontSize: 16,
                fontWeight: 700,
                color: colors.accent,
              }}
            >
              ${price.toFixed(2)}
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 400,
                  color: colors.textSecondary,
                }}
              >
                /{itemUnit}
              </span>
            </span>
            {lineTotal !== undefined &&
              (isWeightBased || quantity > 1) && (
                <p
                  style={{
                    fontSize: 12,
                    color: colors.textSecondary,
                    marginTop: 1,
                  }}
                >
                  {isWeightBased ? quantity.toFixed(1) : quantity} x $
                  {price.toFixed(2)} = ${lineTotal.toFixed(2)}
                </p>
              )}
          </div>
        ) : (
          <span
            style={{
              display: "inline-block",
              background: colors.accent + "18",
              padding: "6px 12px",
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 600,
              color: colors.accent,
            }}
          >
            + Price
          </span>
        )}
      </button>
    </div>
  );
}
