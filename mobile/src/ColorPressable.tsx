import { useRef, useState } from 'react';
import { Animated, Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import { feedbackDuration } from './theme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type Props = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle>;
  fill: string;
  feedbackFill: string;
};

export function ColorPressable({ fill, feedbackFill, style, onPressIn, onPressOut, onHoverIn, onHoverOut, ...props }: Props) {
  const [progress] = useState(() => new Animated.Value(0));
  const hovering = useRef(false);
  const pressing = useRef(false);

  function updateFeedback() {
    Animated.timing(progress, {
      toValue: pressing.current || hovering.current ? 1 : 0,
      duration: feedbackDuration,
      useNativeDriver: false,
      isInteraction: false,
    }).start();
  }

  return (
    <AnimatedPressable
      {...props}
      style={[style, { backgroundColor: progress.interpolate({ inputRange: [0, 1], outputRange: [fill, feedbackFill] }) }]}
      onPressIn={event => {
        pressing.current = true;
        updateFeedback();
        onPressIn?.(event);
      }}
      onPressOut={event => {
        pressing.current = false;
        updateFeedback();
        onPressOut?.(event);
      }}
      onHoverIn={event => {
        hovering.current = true;
        updateFeedback();
        onHoverIn?.(event);
      }}
      onHoverOut={event => {
        hovering.current = false;
        updateFeedback();
        onHoverOut?.(event);
      }}
    />
  );
}
