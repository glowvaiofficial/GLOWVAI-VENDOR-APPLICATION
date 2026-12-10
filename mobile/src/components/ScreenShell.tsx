/**
 * Standard screen frame for the vendor app: AppHeader, a scrolling body on the
 * #F6F8FC canvas, an optional sticky footer, and an error boundary around the body.
 *
 * Navigation (bottom tabs on phones, the left sidebar on desktop) is drawn by
 * app/(vendor)/_layout.tsx. Screens must not draw their own tab bar or sidebar rail.
 */
import React, { useCallback, useRef } from 'react';
import { useFocusEffect } from 'expo-router';
import { Animated, Easing } from 'react-native';
import { useReduceMotion } from '../ui/motion';
import {
  View,
  ScrollView,
  RefreshControl,
  KeyboardAvoidingView,
  StyleSheet,
  Platform,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import AppHeader, { AppHeaderProps, useHeaderHeight } from './AppHeader';
import ErrorBoundary from './ErrorBoundary';
import { useMapLock } from '../features/profile/useMapLock';
import { Colors, Spacing, Breakpoints, Motion } from '../theme/tokens';

export { default as ErrorBoundary, withErrorBoundary, ErrorFallback } from './ErrorBoundary';

export interface ScreenShellProps {
  header?: AppHeaderProps;
  children: React.ReactNode;
  scroll?: boolean;
  keyboardAvoiding?: boolean;
  stickyFooter?: React.ReactNode;
  refreshControl?: React.ReactElement;
  /** Pull-to-refresh: pass the loader and the flag and the shell adds the spinner. */
  onRefresh?: () => void | Promise<void>;
  refreshing?: boolean;
  /** Page background. Defaults to the canvas (#F6F8FC); cards on it are white. */
  backgroundColor?: string;
  testID?: string;
  contentContainerStyle?: StyleProp<ViewStyle>;
  /** Wraps the body in an ErrorBoundary (default true). The header stays usable after a crash. */
  errorBoundary?: boolean;
  /** Maximum content width on wide screens (default 1200). */
  maxContentWidth?: number;
}

export default function ScreenShell({
  header,
  children,
  scroll = true,
  keyboardAvoiding = false,
  stickyFooter,
  refreshControl,
  onRefresh,
  refreshing = false,
  backgroundColor = Colors.canvas,
  testID = 'screen-shell',
  contentContainerStyle,
  errorBoundary = true,
  maxContentWidth = 1200,
}: ScreenShellProps) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const mapLocked = useMapLock();
  const enter = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  // A short fade and 8 px rise each time the screen comes into view; none with reduce motion.
  useFocusEffect(
    useCallback(() => {
      if (reduceMotion) {
        enter.setValue(1);
        return;
      }
      enter.setValue(0);
      Animated.timing(enter, { toValue: 1, duration: Motion.fast + 50, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    }, [enter, reduceMotion]),
  );
  // Safety net: if focus never fires, show the screen anyway.
  React.useEffect(() => {
    const t = setTimeout(() => enter.stopAnimation(v => v === 0 && enter.setValue(1)), 600);
    return () => clearTimeout(t);
  }, [enter]);
  const headerHeight = useHeaderHeight();
  const { width } = useWindowDimensions();
  const isExpanded = width >= Breakpoints.desktop;
  const centered = isExpanded ? { maxWidth: maxContentWidth, alignSelf: 'center' as const } : null;

  const body = <View style={[s.content, centered]}>{children}</View>;

  const main = scroll ? (
    <ScrollView
      scrollEnabled={!mapLocked}
      style={s.flex}
      contentContainerStyle={[s.scrollContent, contentContainerStyle]}
      refreshControl={
        refreshControl ??
        (onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} tintColor={Colors.primary} colors={[Colors.primary]} /> : undefined)
      }
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      {body}
    </ScrollView>
  ) : (
    <View style={[s.flex, contentContainerStyle]}>{body}</View>
  );

  const guarded = errorBoundary ? <ErrorBoundary screen={header?.title}>{main}</ErrorBoundary> : main;

  const wrapped = keyboardAvoiding ? (
    <KeyboardAvoidingView
      style={s.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? headerHeight : 0}
    >
      {guarded}
    </KeyboardAvoidingView>
  ) : (
    guarded
  );

  return (
    <SafeAreaView edges={['left', 'right']} style={[s.flex, { backgroundColor }]} testID={testID}>
      {header ? <AppHeader {...header} /> : null}
      <Animated.View style={[s.flex, { opacity: enter, transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }]}>{wrapped}</Animated.View>
      {stickyFooter ? (
        <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, Spacing.md) }]}>
          <View style={[s.footerInner, centered]}>{stickyFooter}</View>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  scrollContent: { flexGrow: 1, paddingBottom: Spacing.lg },
  content: { flex: 1, width: '100%' },
  // No flex here: in the auto-height footer a flex:1 child collapses to zero height and the buttons overflow below the screen.
  footerInner: { width: '100%' },
  footer: {
    backgroundColor: Colors.card,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    paddingTop: Spacing.md,
    paddingHorizontal: Spacing.lg,
  },
});
