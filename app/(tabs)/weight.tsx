import { useState } from "react";
import {
  Text,
  View,
  Pressable,
  ScrollView,
  TextInput,
  Alert,
  Dimensions,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LineChart } from "react-native-chart-kit";
import { useTheme } from "@/context/ThemeContext";
import { useWeight } from "@/context/WeightContext";

const screenWidth = Dimensions.get("window").width;

export default function WeightScreen() {
  const { colors } = useTheme();
  const { entries, addEntry, removeEntry } = useWeight();
  const [weightInput, setWeightInput] = useState("");

  // Sort entries oldest-first for the chart, newest-first for the list
  const sortedAsc = [...entries].sort((a, b) => a.recordedAt - b.recordedAt);
  const sortedDesc = [...entries].sort((a, b) => b.recordedAt - a.recordedAt);

  // Show last 30 entries on chart
  const chartEntries = sortedAsc.slice(-30);

  const handleLogWeight = () => {
    const value = Number.parseFloat(weightInput);
    if (Number.isNaN(value) || value <= 0) {
      Alert.alert("Invalid Weight", "Please enter a valid weight value.");
      return;
    }
    addEntry(value);
    setWeightInput("");
  };

  const handleDeleteEntry = (localId: string, weight: number) => {
    Alert.alert(
      "Delete Entry",
      `Remove ${weight} lbs entry?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => removeEntry(localId),
        },
      ]
    );
  };

  const formatDate = (timestamp: number) => {
    const d = new Date(timestamp);
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
  };

  const formatDateTime = (timestamp: number) => {
    const d = new Date(timestamp);
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  };

  // Build chart data
  const chartData = {
    labels: chartEntries.map((e, i) => {
      // Show every ~5th label to avoid crowding
      if (chartEntries.length <= 7 || i % Math.ceil(chartEntries.length / 6) === 0) {
        return formatDate(e.recordedAt);
      }
      return "";
    }),
    datasets: [
      {
        data: chartEntries.length > 0 ? chartEntries.map((e) => e.weight) : [0],
        color: () => colors.accent,
        strokeWidth: 2,
      },
    ],
  };

  const chartConfig = {
    backgroundColor: colors.card,
    backgroundGradientFrom: colors.card,
    backgroundGradientTo: colors.card,
    decimalPlaces: 1,
    color: () => colors.accent,
    labelColor: () => colors.textSecondary,
    propsForDots: {
      r: "4",
      strokeWidth: "2",
      stroke: colors.accent,
      fill: colors.card,
    },
    propsForBackgroundLines: {
      stroke: colors.border,
      strokeDasharray: "",
    },
    style: {
      borderRadius: 14,
    },
  };

  // Stats
  const latestWeight = sortedDesc.length > 0 ? sortedDesc[0].weight : null;
  const minWeight =
    entries.length > 0 ? Math.min(...entries.map((e) => e.weight)) : null;
  const maxWeight =
    entries.length > 0 ? Math.max(...entries.map((e) => e.weight)) : null;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {/* Header */}
      <View
        style={{
          paddingTop: 60,
          paddingHorizontal: 20,
          paddingBottom: 16,
          backgroundColor: colors.card,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
        }}
      >
        <Text style={{ fontSize: 28, fontWeight: "800", color: colors.text }}>
          Weight Tracker
        </Text>
        <Text
          style={{ fontSize: 15, color: colors.textSecondary, marginTop: 4 }}
        >
          Log and track your weight over time
        </Text>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, paddingBottom: 100 }}
        keyboardShouldPersistTaps="handled"
      >
        {/* Input Card */}
        <View
          style={{
            backgroundColor: colors.card,
            borderRadius: 14,
            padding: 16,
            marginBottom: 16,
            shadowColor: colors.shadow,
            shadowOffset: { width: 0, height: 2 },
            shadowOpacity: 0.08,
            shadowRadius: 4,
            elevation: 2,
          }}
        >
          <Text
            style={{
              fontSize: 16,
              fontWeight: "700",
              color: colors.text,
              marginBottom: 12,
            }}
          >
            Log Weight
          </Text>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <TextInput
              value={weightInput}
              onChangeText={setWeightInput}
              placeholder="e.g. 165.5"
              placeholderTextColor={colors.disabled}
              keyboardType="decimal-pad"
              returnKeyType="done"
              onSubmitEditing={handleLogWeight}
              style={{
                flex: 1,
                backgroundColor: colors.background,
                borderRadius: 10,
                padding: 14,
                fontSize: 18,
                fontWeight: "600",
                color: colors.text,
                borderWidth: 1,
                borderColor: colors.border,
              }}
            />
            <Pressable
              onPress={handleLogWeight}
              style={{
                backgroundColor: weightInput.trim()
                  ? colors.accent
                  : colors.disabled,
                borderRadius: 10,
                paddingHorizontal: 20,
                justifyContent: "center",
                alignItems: "center",
              }}
            >
              <Ionicons name="add-circle" size={24} color={colors.iconOnAccent} />
            </Pressable>
          </View>
          <Text
            style={{
              fontSize: 13,
              color: colors.textTertiary,
              marginTop: 8,
            }}
          >
            Weight in lbs - recorded with current time
          </Text>
        </View>

        {/* Stats Row */}
        {entries.length > 0 && (
          <View
            style={{
              flexDirection: "row",
              gap: 10,
              marginBottom: 16,
            }}
          >
            <View
              style={{
                flex: 1,
                backgroundColor: colors.card,
                borderRadius: 14,
                padding: 14,
                alignItems: "center",
              }}
            >
              <Text
                style={{ fontSize: 12, color: colors.textSecondary, fontWeight: "600" }}
              >
                Current
              </Text>
              <Text
                style={{
                  fontSize: 20,
                  fontWeight: "800",
                  color: colors.accent,
                  marginTop: 4,
                }}
              >
                {latestWeight?.toFixed(1)}
              </Text>
            </View>
            <View
              style={{
                flex: 1,
                backgroundColor: colors.card,
                borderRadius: 14,
                padding: 14,
                alignItems: "center",
              }}
            >
              <Text
                style={{ fontSize: 12, color: colors.textSecondary, fontWeight: "600" }}
              >
                Low
              </Text>
              <Text
                style={{
                  fontSize: 20,
                  fontWeight: "800",
                  color: "#22c55e",
                  marginTop: 4,
                }}
              >
                {minWeight?.toFixed(1)}
              </Text>
            </View>
            <View
              style={{
                flex: 1,
                backgroundColor: colors.card,
                borderRadius: 14,
                padding: 14,
                alignItems: "center",
              }}
            >
              <Text
                style={{ fontSize: 12, color: colors.textSecondary, fontWeight: "600" }}
              >
                High
              </Text>
              <Text
                style={{
                  fontSize: 20,
                  fontWeight: "800",
                  color: "#f59e0b",
                  marginTop: 4,
                }}
              >
                {maxWeight?.toFixed(1)}
              </Text>
            </View>
          </View>
        )}

        {/* Chart */}
        {chartEntries.length >= 2 && (
          <View
            style={{
              backgroundColor: colors.card,
              borderRadius: 14,
              padding: 12,
              marginBottom: 16,
              shadowColor: colors.shadow,
              shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.08,
              shadowRadius: 4,
              elevation: 2,
            }}
          >
            <Text
              style={{
                fontSize: 16,
                fontWeight: "700",
                color: colors.text,
                marginBottom: 8,
                paddingHorizontal: 4,
              }}
            >
              Progress
            </Text>
            <LineChart
              data={chartData}
              width={screenWidth - 56}
              height={200}
              chartConfig={chartConfig}
              bezier
              withInnerLines
              withOuterLines={false}
              withVerticalLines={false}
              fromZero={false}
              style={{ borderRadius: 14 }}
              yAxisSuffix=""
              segments={4}
            />
          </View>
        )}

        {/* Empty state */}
        {entries.length === 0 && (
          <View style={{ alignItems: "center", paddingTop: 40 }}>
            <Ionicons name="scale-outline" size={80} color={colors.disabled} />
            <Text
              style={{
                fontSize: 20,
                fontWeight: "700",
                color: colors.text,
                marginTop: 20,
              }}
            >
              No Entries Yet
            </Text>
            <Text
              style={{
                fontSize: 16,
                color: colors.textSecondary,
                marginTop: 8,
                textAlign: "center",
              }}
            >
              Log your first weight above to start tracking.
            </Text>
          </View>
        )}

        {/* History */}
        {sortedDesc.length > 0 && (
          <View>
            <Text
              style={{
                fontSize: 16,
                fontWeight: "700",
                color: colors.text,
                marginBottom: 10,
              }}
            >
              History
            </Text>
            {sortedDesc.map((entry) => (
              <Pressable
                key={entry.localId}
                onLongPress={() =>
                  handleDeleteEntry(entry.localId, entry.weight)
                }
                style={{
                  backgroundColor: colors.card,
                  borderRadius: 14,
                  padding: 16,
                  marginBottom: 10,
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                  shadowColor: colors.shadow,
                  shadowOffset: { width: 0, height: 1 },
                  shadowOpacity: 0.05,
                  shadowRadius: 2,
                  elevation: 1,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <View
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 20,
                      backgroundColor: colors.accent + "18",
                      justifyContent: "center",
                      alignItems: "center",
                    }}
                  >
                    <Ionicons
                      name="fitness-outline"
                      size={20}
                      color={colors.accent}
                    />
                  </View>
                  <View>
                    <Text
                      style={{
                        fontSize: 18,
                        fontWeight: "700",
                        color: colors.text,
                      }}
                    >
                      {entry.weight.toFixed(1)} lbs
                    </Text>
                    <Text
                      style={{
                        fontSize: 13,
                        color: colors.textSecondary,
                        marginTop: 2,
                      }}
                    >
                      {formatDateTime(entry.recordedAt)}
                    </Text>
                  </View>
                </View>
                <Pressable
                  onPress={() =>
                    handleDeleteEntry(entry.localId, entry.weight)
                  }
                  hitSlop={8}
                >
                  <Ionicons
                    name="trash-outline"
                    size={18}
                    color={colors.textTertiary}
                  />
                </Pressable>
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}
