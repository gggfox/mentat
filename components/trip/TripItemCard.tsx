import { Text, View, Pressable, TextInput } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/context/ThemeContext";
import type { TripStatus, GroceryItem, TripItem } from "@/stores/groceryStore";
import { QuantityControl } from "@/components/QuantityControl";

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// TripItemCard
// ---------------------------------------------------------------------------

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
    <Pressable
      onLongPress={() => {
        if (ti.item) onEditItem(ti.item);
      }}
      delayLongPress={400}
      style={{
        backgroundColor: colors.card,
        borderRadius: 12,
        padding: 14,
        marginBottom: 10,
        opacity: ti.checked ? 0.6 : 1,
        borderLeftWidth: 3,
        borderLeftColor: ti.checked
          ? "#22c55e"
          : ti.price !== undefined
            ? colors.accent
            : colors.border,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        {/* Checkbox (shopping / completed mode) */}
        {tripStatus !== "planning" && (
          <Pressable
            onPress={() => onToggleChecked(ti.localId)}
            hitSlop={8}
            style={{ marginRight: 10 }}
          >
            <Ionicons
              name={ti.checked ? "checkmark-circle" : "ellipse-outline"}
              size={24}
              color={ti.checked ? "#22c55e" : colors.disabled}
            />
          </Pressable>
        )}

        {/* Emoji */}
        {itemEmoji && (
          <Text style={{ fontSize: 28, marginRight: 10 }}>{itemEmoji}</Text>
        )}

        {/* Info */}
        <View style={{ flex: 1 }}>
          <Text
            style={{
              fontSize: 16,
              fontWeight: "600",
              color: colors.text,
              textDecorationLine: ti.checked ? "line-through" : "none",
            }}
          >
            {itemName}
          </Text>
          <Text
            style={{ fontSize: 13, color: colors.textSecondary, marginTop: 2 }}
          >
            {ti.quantity} {itemUnit}
            {isWeightBased ? "" : ti.quantity !== 1 ? "s" : ""}
            {lastPrice !== undefined &&
              ti.price === undefined &&
              ` · last $${lastPrice.toFixed(2)}/${itemUnit}`}
          </Text>
        </View>

        {/* Quantity controls (planning mode) */}
        {tripStatus === "planning" && (
          <View style={{ marginRight: 8 }}>
            <QuantityControl
              value={ti.quantity}
              onChange={(newQty) => onQuantityChange(ti.localId, newQty)}
              step={isWeightBased ? 0.5 : 1}
              min={0.1}
              formatValue={(v) =>
                isWeightBased ? v.toFixed(1) : String(v)
              }
            />
          </View>
        )}

        {/* Price display / input (shopping mode) */}
        {tripStatus === "shopping" && (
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
        )}

        {/* Completed mode total */}
        {tripStatus === "completed" && lineTotal !== undefined && (
          <View style={{ alignItems: "flex-end" }}>
            <Text
              style={{
                fontSize: 16,
                fontWeight: "700",
                color: colors.accent,
              }}
            >
              ${lineTotal.toFixed(2)}
            </Text>
            {ti.price !== undefined &&
              (isWeightBased || ti.quantity > 1) && (
                <Text
                  style={{
                    fontSize: 12,
                    color: colors.textSecondary,
                    marginTop: 1,
                  }}
                >
                  {isWeightBased ? ti.quantity.toFixed(1) : ti.quantity} x $
                  {ti.price.toFixed(2)}/{itemUnit}
                </Text>
              )}
          </View>
        )}

        {/* Remove button (planning mode) */}
        {tripStatus === "planning" && (
          <Pressable
            onPress={() => onRemove(ti.localId, itemName)}
            hitSlop={8}
            style={{ marginLeft: 4 }}
          >
            <Ionicons
              name="close-circle-outline"
              size={22}
              color={colors.disabled}
            />
          </Pressable>
        )}
      </View>
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// PriceCell – inline price display / input for shopping mode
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
      <View style={{ alignItems: "flex-end" }}>
        <TextInput
          value={editingPriceValue}
          onChangeText={onEditChange}
          onBlur={() => onSave(tripItemId)}
          onSubmitEditing={() => onSave(tripItemId)}
          keyboardType="decimal-pad"
          autoFocus
          placeholder={`per ${itemUnit}`}
          placeholderTextColor={colors.disabled}
          style={{
            backgroundColor: colors.background,
            borderRadius: 8,
            paddingHorizontal: 10,
            paddingVertical: 6,
            fontSize: 16,
            fontWeight: "700",
            color: colors.accent,
            width: 80,
            textAlign: "right",
            borderWidth: 1,
            borderColor: colors.accent,
          }}
        />
      </View>
    );
  }

  return (
    <View style={{ alignItems: "flex-end" }}>
      <Pressable onPress={() => onEditStart(tripItemId, price)}>
        {price !== undefined ? (
          <View style={{ alignItems: "flex-end" }}>
            <Text
              style={{
                fontSize: 16,
                fontWeight: "700",
                color: colors.accent,
              }}
            >
              ${price.toFixed(2)}
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: "400",
                  color: colors.textSecondary,
                }}
              >
                /{itemUnit}
              </Text>
            </Text>
            {lineTotal !== undefined &&
              (isWeightBased || quantity > 1) && (
                <Text
                  style={{
                    fontSize: 12,
                    color: colors.textSecondary,
                    marginTop: 1,
                  }}
                >
                  {isWeightBased ? quantity.toFixed(1) : quantity} x $
                  {price.toFixed(2)} = ${lineTotal.toFixed(2)}
                </Text>
              )}
          </View>
        ) : (
          <View
            style={{
              backgroundColor: colors.accent + "18",
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 8,
            }}
          >
            <Text
              style={{
                fontSize: 13,
                fontWeight: "600",
                color: colors.accent,
              }}
            >
              + Price
            </Text>
          </View>
        )}
      </Pressable>
    </View>
  );
}
