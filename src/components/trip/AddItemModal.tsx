import { useState, useMemo } from "react";
import { Search, X, PlusCircle, ArrowLeft } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { useTheme } from "@/context/ThemeContext";
import {
  useGroceryStore,
  type GroceryItem,
  type PricingType,
} from "@/stores/groceryStore";
import { BottomSheetModal } from "@/components/BottomSheetModal";
import { SegmentedControl } from "@/components/SegmentedControl";
import { FormField, ThemedTextInput } from "@/components/FormField";

interface AddItemModalProps {
  visible: boolean;
  onDismiss: () => void;
  existingItemIds: Set<string>;
  onAddExistingItem: (item: GroceryItem) => void;
  onCreateAndAddItem: (input: {
    name: string;
    emoji?: string;
    category?: string;
    pricingType: PricingType;
    unit: string;
    quantity: number;
  }) => void;
}

export function AddItemModal({
  visible,
  onDismiss,
  existingItemIds,
  onAddExistingItem,
  onCreateAndAddItem,
}: Readonly<AddItemModalProps>) {
  const { colors } = useTheme();

  const { items: allItems, searchItems, getLastPrice } = useGroceryStore(
    useShallow((s) => ({
      items: s.items,
      searchItems: s.searchItems,
      getLastPrice: s.getLastPrice,
    }))
  );

  const [searchQuery, setSearchQuery] = useState("");
  const [showNewItemForm, setShowNewItemForm] = useState(false);

  const [newItemName, setNewItemName] = useState("");
  const [newItemEmoji, setNewItemEmoji] = useState("");
  const [newItemCategory, setNewItemCategory] = useState("");
  const [newItemPricingType, setNewItemPricingType] =
    useState<PricingType>("unit");
  const [newItemUnit, setNewItemUnit] = useState("each");
  const [newItemQuantity, setNewItemQuantity] = useState("1");

  const searchResults = useMemo(() => {
    const results = searchQuery.trim()
      ? searchItems(searchQuery)
      : allItems;
    return results.filter((i) => !existingItemIds.has(i.localId));
  }, [searchQuery, searchItems, allItems, existingItemIds]);

  const resetForm = () => {
    setNewItemName("");
    setNewItemEmoji("");
    setNewItemCategory("");
    setNewItemPricingType("unit");
    setNewItemUnit("each");
    setNewItemQuantity("1");
    setShowNewItemForm(false);
    setSearchQuery("");
  };

  const handleDismiss = () => {
    resetForm();
    onDismiss();
  };

  const handleAddExisting = (item: GroceryItem) => {
    resetForm();
    onAddExistingItem(item);
  };

  const handleCreateAndAdd = () => {
    const name = newItemName.trim();
    if (!name) return;
    onCreateAndAddItem({
      name,
      emoji: newItemEmoji || undefined,
      category: newItemCategory || undefined,
      pricingType: newItemPricingType,
      unit: newItemUnit,
      quantity: Number.parseFloat(newItemQuantity) || 1,
    });
    resetForm();
  };

  return (
    <BottomSheetModal
      visible={visible}
      onDismiss={handleDismiss}
      position="center"
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: 20,
          borderBottom: `1px solid ${colors.border}`,
        }}
      >
        <span style={{ fontSize: 18, fontWeight: 700, color: colors.text }}>
          Add Item
        </span>
        <button onClick={handleDismiss} style={{ display: "flex" }}>
          <X size={24} color={colors.textSecondary} />
        </button>
      </div>

      {!showNewItemForm ? (
        <div style={{ flex: 1, overflow: "auto", padding: 16 }}>
          {/* Search */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              background: colors.background,
              borderRadius: 10,
              padding: "0 12px",
              border: `1px solid ${colors.border}`,
              marginBottom: 16,
            }}
          >
            <Search size={18} color={colors.disabled} />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search items..."
              className="input"
              style={{
                border: "none",
                background: "transparent",
                flex: 1,
              }}
            />
          </div>

          {/* Create new */}
          <button
            onClick={() => {
              setShowNewItemForm(true);
              setNewItemName(searchQuery);
            }}
            style={{
              display: "flex",
              alignItems: "center",
              width: "100%",
              padding: 14,
              background: colors.accent + "10",
              borderRadius: 10,
              border: `1px dashed ${colors.accent}30`,
              marginBottom: 16,
              gap: 10,
            }}
          >
            <PlusCircle size={22} color={colors.accent} />
            <span
              style={{ fontSize: 15, fontWeight: 600, color: colors.accent }}
            >
              Create New Item
              {searchQuery.trim() ? `: "${searchQuery.trim()}"` : ""}
            </span>
          </button>

          {/* List */}
          {searchResults.map((item) => {
            const lastPr = getLastPrice(item.localId);
            return (
              <button
                key={item.localId}
                onClick={() => handleAddExisting(item)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  width: "100%",
                  padding: 14,
                  background: colors.card,
                  borderRadius: 10,
                  marginBottom: 8,
                  border: `1px solid ${colors.border}`,
                  textAlign: "left",
                }}
              >
                {item.emoji && (
                  <span style={{ fontSize: 24, marginRight: 12 }}>
                    {item.emoji}
                  </span>
                )}
                <div style={{ flex: 1 }}>
                  <span
                    style={{
                      fontSize: 16,
                      fontWeight: 600,
                      color: colors.text,
                    }}
                  >
                    {item.name}
                  </span>
                  <p
                    style={{
                      fontSize: 13,
                      color: colors.textSecondary,
                      marginTop: 2,
                    }}
                  >
                    {item.category ?? "Uncategorized"} · per {item.unit}
                  </p>
                </div>
                {lastPr !== undefined && (
                  <span
                    style={{
                      fontSize: 14,
                      fontWeight: 600,
                      color: colors.accent,
                    }}
                  >
                    ${lastPr.toFixed(2)}
                  </span>
                )}
                <PlusCircle
                  size={24}
                  color={colors.accent}
                  style={{ marginLeft: 8 }}
                />
              </button>
            );
          })}

          {searchResults.length === 0 && !!searchQuery.trim() && (
            <p
              style={{
                textAlign: "center",
                color: colors.textSecondary,
                fontSize: 15,
                marginTop: 20,
              }}
            >
              No items match "{searchQuery.trim()}"
            </p>
          )}
        </div>
      ) : (
        <div style={{ flex: 1, overflow: "auto", padding: 20 }}>
          <button
            onClick={() => setShowNewItemForm(false)}
            style={{
              display: "flex",
              alignItems: "center",
              marginBottom: 20,
              gap: 4,
            }}
          >
            <ArrowLeft size={18} color={colors.accent} />
            <span
              style={{
                fontSize: 15,
                color: colors.accent,
                fontWeight: 600,
              }}
            >
              Back to Search
            </span>
          </button>

          <FormField label="Name" required style={{ marginBottom: 16 }}>
            <ThemedTextInput
              value={newItemName}
              onChange={(e) => setNewItemName(e.target.value)}
              placeholder="e.g. Organic Avocado"
              autoFocus
            />
          </FormField>

          <div
            style={{ display: "flex", gap: 12, marginBottom: 16 }}
          >
            <FormField label="Emoji" style={{ width: 80 }}>
              <ThemedTextInput
                value={newItemEmoji}
                onChange={(e) => setNewItemEmoji(e.target.value)}
                placeholder="🛒"
                style={{ fontSize: 20, textAlign: "center" }}
              />
            </FormField>
            <FormField label="Category" style={{ flex: 1 }}>
              <ThemedTextInput
                value={newItemCategory}
                onChange={(e) => setNewItemCategory(e.target.value)}
                placeholder="e.g. Produce"
              />
            </FormField>
          </div>

          <FormField label="Pricing Type" style={{ marginBottom: 16 }}>
            <SegmentedControl<PricingType>
              options={[
                { value: "unit", label: "Per Unit" },
                { value: "weight", label: "By Weight" },
              ]}
              value={newItemPricingType}
              onChange={(pt) => {
                setNewItemPricingType(pt);
                setNewItemUnit(pt === "unit" ? "each" : "kg");
              }}
            />
          </FormField>

          <div
            style={{ display: "flex", gap: 12, marginBottom: 24 }}
          >
            <FormField label="Unit" style={{ flex: 1 }}>
              <ThemedTextInput
                value={newItemUnit}
                onChange={(e) => setNewItemUnit(e.target.value)}
                placeholder="each, lb, kg..."
              />
            </FormField>
            <FormField label="Quantity" style={{ flex: 1 }}>
              <ThemedTextInput
                value={newItemQuantity}
                onChange={(e) => setNewItemQuantity(e.target.value)}
                inputMode="decimal"
              />
            </FormField>
          </div>

          <button
            onClick={handleCreateAndAdd}
            style={{
              width: "100%",
              background: newItemName.trim()
                ? colors.accent
                : colors.disabled,
              padding: "14px 0",
              borderRadius: 12,
              fontSize: 16,
              fontWeight: 700,
              color: colors.iconOnAccent,
              textAlign: "center",
            }}
          >
            Add to Trip
          </button>
        </div>
      )}
    </BottomSheetModal>
  );
}
