import { GlassContainer, type GlassStyle, GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import type { ReactNode } from "react";
import { Platform, Pressable, type StyleProp, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { colors, radius } from "@/theme";

export function canUseLiquidGlass(): boolean {
  try {
    return Platform.OS === "ios" && isLiquidGlassAvailable();
  } catch {
    return false;
  }
}

export function GlassCluster({
  children,
  spacing = 8,
  style,
}: {
  children: ReactNode;
  spacing?: number;
  style?: StyleProp<ViewStyle>;
}) {
  if (canUseLiquidGlass()) {
    return (
      <GlassContainer spacing={spacing} style={[styles.cluster, style]}>
        {children}
      </GlassContainer>
    );
  }
  return <View style={[styles.cluster, { gap: spacing }, style]}>{children}</View>;
}

export function GlassSurface({
  children,
  style,
  glassStyle = "regular",
  interactive = false,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  glassStyle?: GlassStyle;
  interactive?: boolean;
}) {
  if (canUseLiquidGlass()) {
    return (
      <GlassView
        glassEffectStyle={glassStyle}
        colorScheme="dark"
        isInteractive={interactive}
        style={[styles.glassBase, style]}
      >
        {children}
      </GlassView>
    );
  }
  return <View style={[styles.fallbackSurface, style]}>{children}</View>;
}

export function GlassPillButton({
  label,
  onPress,
  active,
  danger,
  disabled,
  style,
}: {
  label: string;
  onPress: () => void;
  active?: boolean;
  danger?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const inner = (
    <Text
      style={[styles.pillText, active && styles.pillTextActive, danger && { color: colors.danger }]}
      numberOfLines={1}
    >
      {label}
    </Text>
  );

  if (canUseLiquidGlass() && !active) {
    return (
      <Pressable
        onPress={onPress}
        disabled={disabled}
        style={({ pressed }) => [disabled && styles.disabled, pressed && styles.pressed, style]}
      >
        <GlassView
          glassEffectStyle="regular"
          colorScheme="dark"
          isInteractive
          style={[styles.pillGlass, danger && styles.pillDanger]}
        >
          {inner}
        </GlassView>
      </Pressable>
    );
  }

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.pillFallback,
        active && styles.pillActive,
        danger && styles.pillDanger,
        disabled && styles.disabled,
        pressed && styles.pressed,
        style,
      ]}
    >
      {inner}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  cluster: {
    flexDirection: "row",
    alignItems: "center",
  },
  glassBase: {
    borderRadius: radius.md,
    overflow: "hidden",
  },
  fallbackSurface: {
    backgroundColor: "#141414",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    overflow: "hidden",
  },
  pillGlass: {
    borderRadius: radius.pill,
    paddingHorizontal: 16,
    minHeight: 38,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  pillFallback: {
    borderRadius: radius.pill,
    paddingHorizontal: 16,
    minHeight: 38,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#141414",
    borderWidth: 1,
    borderColor: colors.border,
  },
  pillActive: {
    backgroundColor: colors.primaryBg,
    borderColor: colors.primaryBg,
  },
  pillDanger: {
    borderColor: colors.dangerBorder,
  },
  pillText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "600",
  },
  pillTextActive: {
    color: colors.primaryText,
  },
  disabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.82,
  },
});
