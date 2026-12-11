/**
 * Shared UI primitives for the whole vendor app. Every value comes from src/theme/tokens.ts, so a screen built from
 * these looks like the rest of the product: 16 px cards, 12 px controls, 52 px primary buttons, 44 px touch targets.
 *
 * Button, Card, Row, Chip, Badge, Input, Select, EmptyState, ErrorState, Skeleton, Toast, ConnectionChip, SectionTitle.
 */
import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BorderRadii, Colors, Layout, Spacing } from '../theme/tokens';
import { FontFamily, TypeScale } from '../theme/typography';
import { useConnectionStatus } from '../services/connection';
import { useReduceMotion } from './motion';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

// Button
export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive';

export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  /** 44 px high instead of 52 px, for use inside rows and cards. */
  compact?: boolean;
  accessibilityLabel?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

const BUTTON_TONE: Record<ButtonVariant, { bg: string; pressed: string; fg: string; border: string }> = {
  primary: { bg: Colors.primary, pressed: Colors.primaryPressed, fg: Colors.textOnPrimary, border: Colors.primary },
  secondary: { bg: Colors.card, pressed: Colors.surface, fg: Colors.textPrimary, border: Colors.borderStrong },
  ghost: { bg: 'transparent', pressed: Colors.primaryLight, fg: Colors.primary, border: 'transparent' },
  destructive: { bg: Colors.card, pressed: Colors.dangerLight, fg: Colors.dangerText, border: Colors.dangerBorder },
};

export const Button = memo(function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  loading = false,
  disabled = false,
  compact = false,
  accessibilityLabel,
  testID,
  style,
}: ButtonProps) {
  const tone = BUTTON_TONE[variant];
  const off = disabled || loading;
  const fg = off && variant === 'primary' ? Colors.disabledText : tone.fg;
  return (
    <Pressable
      onPress={off ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: off, busy: loading }}
      testID={testID}
      style={({ pressed }) => [
        ui.button,
        { minHeight: compact ? Layout.touch : Layout.buttonHeight },
        {
          backgroundColor: off && variant === 'primary' ? Colors.disabledBg : pressed ? tone.pressed : tone.bg,
          borderColor: off && variant === 'primary' ? Colors.disabledBg : tone.border,
        },
        off && variant !== 'primary' && ui.dimmed,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={18} color={fg} /> : null}
          <Text style={[ui.buttonText, { color: fg }]} numberOfLines={1}>
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
});

// Card, Row, SectionTitle
export function Card({ children, style, padded = true }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; padded?: boolean }) {
  return <View style={[ui.card, padded && ui.cardPadded, style]}>{children}</View>;
}

export function SectionTitle({ title, hint, style }: { title: string; hint?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[ui.sectionTitle, style]}>
      <Text accessibilityRole="header" style={ui.sectionTitleText}>
        {title}
      </Text>
      {hint ? <Text style={ui.sectionHint}>{hint}</Text> : null}
    </View>
  );
}

export interface RowProps {
  label: string;
  value?: string;
  detail?: string;
  icon?: IconName;
  onPress?: () => void;
  /** Hides the bottom hairline on the last row of a card. */
  last?: boolean;
  muted?: boolean;
  right?: React.ReactNode;
  accessibilityLabel?: string;
  testID?: string;
}

/** A 56 px list row: optional icon, label, value or detail, and a chevron when it opens something. */
export const Row = memo(function Row({ label, value, detail, icon, onPress, last, muted, right, accessibilityLabel, testID }: RowProps) {
  const body = (
    <>
      {icon ? (
        <View style={ui.rowIcon}>
          <Ionicons name={icon} size={18} color={Colors.primary} />
        </View>
      ) : null}
      <View style={ui.rowText}>
        <Text style={ui.rowLabel} numberOfLines={1}>
          {label}
        </Text>
        {detail ? (
          <Text style={ui.rowDetail} numberOfLines={2}>
            {detail}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text style={[ui.rowValue, muted && { color: Colors.textMuted }]} numberOfLines={2}>
          {value}
        </Text>
      ) : null}
      {right}
      {onPress ? <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} /> : null}
    </>
  );
  const style = [ui.row, !last && ui.rowLine];
  if (!onPress) return <View style={style}>{body}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? [label, value ?? detail].filter(Boolean).join(', ')}
      testID={testID}
      style={({ pressed }) => [style, pressed && { backgroundColor: Colors.surface }]}
    >
      {body}
    </Pressable>
  );
});

// Chip, Badge
export const Chip = memo(function Chip({ label, active, onPress, count }: { label: string; active?: boolean; onPress: () => void; count?: number }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      accessibilityLabel={count != null ? `${label}, ${count}` : label}
      style={[ui.chip, active && ui.chipOn]}
    >
      <Text style={[ui.chipText, active && { color: Colors.primary }]}>{count != null ? `${label} ${count}` : label}</Text>
    </Pressable>
  );
});

export type BadgeTone = 'neutral' | 'info' | 'success' | 'danger';
const BADGE: Record<BadgeTone, { fg: string; bg: string }> = {
  neutral: { fg: Colors.textSecondary, bg: Colors.surface },
  info: { fg: Colors.infoText, bg: Colors.primaryLight },
  success: { fg: Colors.successText, bg: Colors.successLight },
  danger: { fg: Colors.dangerText, bg: Colors.dangerLight },
};

export const Badge = memo(function Badge({ label, tone = 'neutral' }: { label: string; tone?: BadgeTone }) {
  const t = BADGE[tone];
  return (
    <View style={[ui.badge, { backgroundColor: t.bg }]}>
      <Text style={[ui.badgeText, { color: t.fg }]}>{label}</Text>
    </View>
  );
});

// Input, Select
export interface InputProps extends Omit<TextInputProps, 'style'> {
  label: string;
  helper?: string;
  error?: string | null;
}

export const Input = React.forwardRef<TextInput, InputProps>(function Input({ label, helper, error, ...rest }, ref) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={ui.field}>
      <Text style={ui.fieldLabel}>{label}</Text>
      <TextInput
        ref={ref}
        accessibilityLabel={label}
        placeholderTextColor={Colors.textSubtle}
        {...rest}
        onFocus={e => {
          setFocused(true);
          rest.onFocus?.(e);
        }}
        onBlur={e => {
          setFocused(false);
          rest.onBlur?.(e);
        }}
        style={[ui.input, focused && ui.inputFocus, !!error && ui.inputError]}
      />
      {error ? (
        <Text style={ui.fieldError} accessibilityRole="alert">
          {error}
        </Text>
      ) : helper ? (
        <Text style={ui.fieldHelper}>{helper}</Text>
      ) : null}
    </View>
  );
});

export interface SelectOption {
  value: string;
  label: string;
}

/** A tap-to-open list of options in a bottom sheet (no native picker, so it looks the same on every phone). */
export function Select({
  label,
  value,
  options,
  onChange,
  helper,
  error,
}: {
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  helper?: string;
  error?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find(o => o.value === value);
  return (
    <View style={ui.field}>
      <Text style={ui.fieldLabel}>{label}</Text>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${current?.label ?? 'not chosen'}`}
        style={[ui.input, ui.select, !!error && ui.inputError]}
      >
        <Text style={[ui.selectText, !current && { color: Colors.textSubtle }]} numberOfLines={1}>
          {current?.label ?? 'Choose'}
        </Text>
        <Ionicons name="chevron-down" size={18} color={Colors.textMuted} />
      </Pressable>
      {error ? <Text style={ui.fieldError}>{error}</Text> : helper ? <Text style={ui.fieldHelper}>{helper}</Text> : null}
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={ui.scrim} onPress={() => setOpen(false)} accessibilityLabel="Close" accessibilityRole="button" />
        <View style={ui.sheet}>
          <Text style={ui.sheetTitle}>{label}</Text>
          {options.map(o => (
            <Pressable
              key={o.value}
              onPress={() => {
                onChange(o.value);
                setOpen(false);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: o.value === value }}
              style={ui.option}
            >
              <Text style={[ui.optionText, o.value === value && { color: Colors.primary, fontFamily: FontFamily.semibold }]}>{o.label}</Text>
              {o.value === value ? <Ionicons name="checkmark" size={18} color={Colors.primary} /> : null}
            </Pressable>
          ))}
        </View>
      </Modal>
    </View>
  );
}

// EmptyState, ErrorState
export function EmptyState({
  icon = 'file-tray-outline',
  title,
  message,
  action,
}: {
  icon?: IconName;
  title: string;
  message?: string;
  action?: { label: string; onPress: () => void };
}) {
  return (
    <View style={ui.state}>
      <View style={ui.stateIcon}>
        <Ionicons name={icon} size={26} color={Colors.primary} />
      </View>
      <Text style={ui.stateTitle} accessibilityRole="header">
        {title}
      </Text>
      {message ? <Text style={ui.stateBody}>{message}</Text> : null}
      {action ? <Button label={action.label} variant="secondary" compact onPress={action.onPress} style={ui.stateButton} /> : null}
    </View>
  );
}

export function ErrorState({ message, onRetry, title = 'Could not load this' }: { message: string; onRetry?: () => void; title?: string }) {
  return (
    <View style={ui.state} accessibilityRole="alert">
      <View style={[ui.stateIcon, { backgroundColor: Colors.dangerLight }]}>
        <Ionicons name="cloud-offline-outline" size={26} color={Colors.dangerText} />
      </View>
      <Text style={ui.stateTitle}>{title}</Text>
      <Text style={ui.stateBody}>{message}</Text>
      {onRetry ? <Button label="Retry" icon="refresh" variant="secondary" compact onPress={onRetry} style={ui.stateButton} /> : null}
    </View>
  );
}

// Skeleton
export function Skeleton({ height = 16, width = '100%', radius = 8, style }: { height?: number; width?: number | `${number}%`; radius?: number; style?: StyleProp<ViewStyle> }) {
  const opacity = useRef(new Animated.Value(0.5)).current;
  const reduce = useReduceMotion();
  useEffect(() => {
    if (reduce) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.5, duration: 700, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity, reduce]);
  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ height, width, borderRadius: radius, backgroundColor: Colors.border, opacity }, style]}
    />
  );
}

/** Card-shaped skeletons (a title line and two shorter lines). Use while a list loads. */
export function SkeletonCards({ count = 3 }: { count?: number }) {
  return (
    <View style={{ gap: Layout.gap }} accessibilityLabel="Loading" accessibilityRole="progressbar">
      {Array.from({ length: count }, (_, i) => (
        <Card key={i} style={{ gap: Spacing.sm }}>
          <Skeleton height={16} width="55%" />
          <Skeleton height={12} width="90%" />
          <Skeleton height={12} width="40%" />
        </Card>
      ))}
    </View>
  );
}

// Toast
export function useToast(ms = 3500) {
  const [text, setText] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const show = useCallback(
    (message: string) => {
      setText(message);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setText(null), ms);
    },
    [ms],
  );
  return { text, show };
}

export function Toast({ text, bottom = Spacing.lg }: { text: string | null; bottom?: number }) {
  if (!text) return null;
  return (
    <View pointerEvents="none" style={[ui.toastWrap, { bottom }]} accessibilityLiveRegion="polite">
      <View style={ui.toast}>
        <Text style={ui.toastText}>{text}</Text>
      </View>
    </View>
  );
}

// ConnectionChip
/** The connection chip is retired: a failed action shows its own message, and nothing says "Offline" or "Slow" in the header. */
export function ConnectionChip() {
  return null;
}

export const ui = StyleSheet.create({
  button: {
    borderRadius: BorderRadii.button,
    borderWidth: 1,
    paddingHorizontal: Spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  dimmed: { opacity: 0.5 },
  buttonText: { fontFamily: FontFamily.semibold, fontSize: 16, lineHeight: 22 },
  card: { backgroundColor: Colors.card, borderRadius: BorderRadii.card, borderWidth: 1, borderColor: Colors.border, overflow: 'hidden' },
  cardPadded: { padding: Spacing.lg },
  sectionTitle: { paddingTop: Spacing.xs },
  sectionTitleText: { ...TypeScale.label, color: Colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.6 },
  sectionHint: { ...TypeScale.caption, color: Colors.textMuted, marginTop: 2 },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md },
  rowLine: { borderBottomWidth: 1, borderBottomColor: Colors.border },
  rowIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: Colors.primaryLight, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, minWidth: 0 },
  rowLabel: { ...TypeScale.bodyStrong, color: Colors.textPrimary },
  rowDetail: { ...TypeScale.caption, color: Colors.textMuted, marginTop: 2 },
  rowValue: { ...TypeScale.body, color: Colors.textSecondary, maxWidth: '55%', textAlign: 'right' },
  chip: { minHeight: 36, paddingHorizontal: Spacing.md, borderRadius: BorderRadii.pill, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.card, alignItems: 'center', justifyContent: 'center' },
  chipOn: { backgroundColor: Colors.primaryLight, borderColor: Colors.primaryBorder },
  chipText: { ...TypeScale.bodyStrong, color: Colors.textSecondary },
  badge: { alignSelf: 'flex-start', paddingHorizontal: Spacing.sm, paddingVertical: 3, borderRadius: BorderRadii.pill },
  badgeText: { ...TypeScale.label },
  field: { gap: 6 },
  fieldLabel: { ...TypeScale.bodyStrong, color: Colors.textPrimary },
  input: { minHeight: 48, borderRadius: BorderRadii.input, borderWidth: 1, borderColor: Colors.inputBorder, backgroundColor: Colors.card, paddingHorizontal: Spacing.md, fontFamily: FontFamily.regular, fontSize: 16, color: Colors.textPrimary },
  inputFocus: { borderColor: Colors.primary, borderWidth: 2 },
  inputError: { borderColor: Colors.danger },
  fieldHelper: { ...TypeScale.caption, color: Colors.textMuted },
  fieldError: { ...TypeScale.caption, color: Colors.dangerText },
  select: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  selectText: { flex: 1, fontFamily: FontFamily.regular, fontSize: 16, color: Colors.textPrimary },
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: Colors.overlay },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: Colors.card, borderTopLeftRadius: BorderRadii.sheet, borderTopRightRadius: BorderRadii.sheet, padding: Spacing.lg, paddingBottom: Spacing.xl },
  sheetTitle: { ...TypeScale.title, color: Colors.textPrimary, marginBottom: Spacing.sm },
  option: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  optionText: { ...TypeScale.body, fontSize: 16, color: Colors.textPrimary },
  state: { alignItems: 'center', paddingVertical: Spacing.xl, paddingHorizontal: Spacing.lg, gap: Spacing.sm },
  stateIcon: { width: 56, height: 56, borderRadius: BorderRadii.card, backgroundColor: Colors.primaryLight, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.xs },
  stateTitle: { ...TypeScale.title, color: Colors.textPrimary, textAlign: 'center' },
  stateBody: { ...TypeScale.body, color: Colors.textSecondary, textAlign: 'center', maxWidth: 360 },
  stateButton: { marginTop: Spacing.sm, minWidth: 160 },
  toastWrap: { position: 'absolute', left: Spacing.lg, right: Spacing.lg, alignItems: 'center' },
  toast: { backgroundColor: Colors.textPrimary, borderRadius: BorderRadii.input, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, maxWidth: 480 },
  toastText: { ...TypeScale.bodyStrong, color: Colors.textOnPrimary },
  connChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: Spacing.sm, height: 28, borderRadius: BorderRadii.pill, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border },
  connText: { ...TypeScale.label, color: Colors.textSecondary },
});
