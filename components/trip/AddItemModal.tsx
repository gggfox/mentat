import { useState, useMemo } from "react";
import { Text, View, Pressable, ScrollView, TextInput } from "react-native";
import { Ionicons } from "@expo/vector-icons";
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

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// AddItemModal
// ---------------------------------------------------------------------------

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

  // ---- Local search state ------------------------------------------------
  const [searchQuery, setSearchQuery] = useState("");
  const [showNewItemForm, setShowNewItemForm] = useState(false);

  // ---- New item form state -----------------------------------------------
  const [newItemName, setNewItemName] = useState("");
  const [newItemEmoji, setNewItemEmoji] = useState("");
  const [newItemCategory, setNewItemCategory] = useState("");
  const [newItemPricingType, setNewItemPricingType] =
    useState<PricingType>("unit");
  const [newItemUnit, setNewItemUnit] = useState("each");
  const [newItemQuantity, setNewItemQuantity] = useState("1");

  // ---- Derived -----------------------------------------------------------
  const searchResults = useMemo(() => {
    const results = searchQuery.trim()
      ? searchItems(searchQuery)
      : allItems;
    return results.filter((i) => !existingItemIds.has(i.localId));
  }, [searchQuery, searchItems, allItems, existingItemIds]);

  // ---- Helpers -----------------------------------------------------------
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

  // ---- Render ------------------------------------------------------------
  return (
    <BottomSheetModal
      visible={visible}
      onDismiss={handleDismiss}
      position="bottom"
    >
      {/* Modal header */}
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
          padding: 20,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
        }}
      >
        <Text
          style={{ fontSize: 18, fontWeight: "700", color: colors.text }}
        >
          Add Item
        </Text>
        <Pressable onPress={handleDismiss}>
          <Ionicons name="close" size={24} color={colors.textSecondary} />
        </Pressable>
      </View>

      {!showNewItemForm ? (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 16 }}
          keyboardShouldPersistTaps="handled"
        >
          {/* Search input */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              backgroundColor: colors.background,
              borderRadius: 10,
              paddingHorizontal: 12,
              borderWidth: 1,
              borderColor: colors.border,
              marginBottom: 16,
            }}
          >
            <Ionicons name="search" size={18} color={colors.disabled} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search items..."
              placeholderTextColor={colors.disabled}
              style={{
                flex: 1,
                padding: 12,
                fontSize: 16,
                color: colors.text,
              }}
            />
          </View>

          {/* Create new item button */}
          <Pressable
            onPress={() => {
              setShowNewItemForm(true);
              setNewItemName(searchQuery);
            }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              padding: 14,
              backgroundColor: colors.accent + "10",
              borderRadius: 10,
              borderWidth: 1,
              borderColor: colors.accent + "30",
              borderStyle: "dashed",
              marginBottom: 16,
              gap: 10,
            }}
          >
            <Ionicons
              name="add-circle-outline"
              size={22}
              color={colors.accent}
            />
            <Text
              style={{
                fontSize: 15,
                fontWeight: "600",
                color: colors.accent,
              }}
            >
              Create New Item
              {searchQuery.trim() ? `: "${searchQuery.trim()}"` : ""}
            </Text>
          </Pressable>

          {/* Existing items list */}
          {searchResults.map((item) => {
            const lastPr = getLastPrice(item.localId);
            return (
              <Pressable
                key={item.localId}
                onPress={() => handleAddExisting(item)}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  padding: 14,
                  backgroundColor: colors.card,
                  borderRadius: 10,
                  marginBottom: 8,
                  borderWidth: 1,
                  borderColor: colors.border,
                }}
              >
                {item.emoji && (
                  <Text style={{ fontSize: 24, marginRight: 12 }}>
                    {item.emoji}
                  </Text>
                )}
                <View style={{ flex: 1 }}>
                  <Text
                    style={{
                      fontSize: 16,
                      fontWeight: "600",
                      color: colors.text,
                    }}
                  >
                    {item.name}
                  </Text>
                  <Text
                    style={{
                      fontSize: 13,
                      color: colors.textSecondary,
                      marginTop: 2,
                    }}
                  >
                    {item.category ?? "Uncategorized"} · per {item.unit}
                  </Text>
                </View>
                {lastPr !== undefined && (
                  <Text
                    style={{
                      fontSize: 14,
                      fontWeight: "600",
                      color: colors.accent,
                    }}
                  >
                    ${lastPr.toFixed(2)}
                  </Text>
                )}
                <Ionicons
                  name="add-circle"
                  size={24}
                  color={colors.accent}
                  style={{ marginLeft: 8 }}
                />
              </Pressable>
            );
          })}

          {searchResults.length === 0 && !!searchQuery.trim() && (
            <Text
              style={{
                textAlign: "center",
                color: colors.textSecondary,
                fontSize: 15,
                marginTop: 20,
              }}
            >
              No items match "{searchQuery.trim()}"
            </Text>
          )}
        </ScrollView>
      ) : (
        /* New item form */
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 20 }}
          keyboardShouldPersistTaps="handled"
        >
          <Pressable
            onPress={() => setShowNewItemForm(false)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              marginBottom: 20,
              gap: 4,
            }}
          >
            <Ionicons name="arrow-back" size={18} color={colors.accent} />
            <Text
              style={{
                fontSize: 15,
                color: colors.accent,
                fontWeight: "600",
              }}
            >
              Back to Search
            </Text>
          </Pressable>

          {/* Name */}
          <FormField label="Name" required style={{ marginBottom: 16 }}>
            <ThemedTextInput
              value={newItemName}
              onChangeText={setNewItemName}
              placeholder="e.g. Organic Avocado"
              autoFocus
            />
          </FormField>

          {/* Emoji + Category row */}
          <View style={{ flexDirection: "row", gap: 12, marginBottom: 16 }}>
            <FormField label="Emoji" style={{ width: 80 }}>
              <ThemedTextInput
                value={newItemEmoji}
                onChangeText={setNewItemEmoji}
                placeholder="🛒"
                style={{ fontSize: 20, textAlign: "center" }}
              />
            </FormField>
            <FormField label="Category" style={{ flex: 1 }}>
              <ThemedTextInput
                value={newItemCategory}
                onChangeText={setNewItemCategory}
                placeholder="e.g. Produce"
              />
            </FormField>
          </View>

          {/* Pricing type toggle */}
          <FormField label="Pricing Type" style={{ marginBottom: 16 }}>
            <SegmentedControl<PricingType>
              options={[
                { value: "unit", label: "Per Unit" },
                { value: "weight", label: "By Weight" },
              ]}
              value={newItemPricingType}
              onChange={(pt) => {
                setNewItemPricingType(pt);
                setNewItemUnit(pt === "unit" ? "each" : "lb");
              }}
            />
          </FormField>

          {/* Unit + Quantity row */}
          <View style={{ flexDirection: "row", gap: 12, marginBottom: 24 }}>
            <FormField label="Unit" style={{ flex: 1 }}>
              <ThemedTextInput
                value={newItemUnit}
                onChangeText={setNewItemUnit}
                placeholder="each, lb, kg..."
              />
            </FormField>
            <FormField label="Quantity" style={{ flex: 1 }}>
              <ThemedTextInput
                value={newItemQuantity}
                onChangeText={setNewItemQuantity}
                keyboardType="decimal-pad"
              />
            </FormField>
          </View>

          {/* Submit */}
          <Pressable
            onPress={handleCreateAndAdd}
            style={{
              backgroundColor: newItemName.trim()
                ? colors.accent
                : colors.disabled,
              paddingVertical: 14,
              borderRadius: 12,
              alignItems: "center",
            }}
          >
            <Text
              style={{
                fontSize: 16,
                fontWeight: "700",
                color: colors.iconOnAccent,
              }}
            >
              Add to Trip
            </Text>
          </Pressable>
        </ScrollView>
      )}
    </BottomSheetModal>
  );
}
