'use client';

import * as React from 'react';
import { motion, type Variants } from 'motion/react';

import { getVariants, useAnimateIconContext, IconWrapper, type IconProps } from '@animate-ui/react/icons';

// From hugeicons-animated "user-remove-01" (MIT), moved to the Animate UI icon wrapper used by every icon here.
type UserRemove01Props = IconProps<keyof typeof animations>;

const ease = [0.23, 1, 0.32, 1] as const;

const animations = {
  default: {
    person: {
      initial: { x: 0, scale: 1, transition: { duration: 0.54, ease } },
      animate: { x: [0, -1.5, 0.35, 0], scale: [1, 0.97, 1.01, 1], transition: { duration: 0.54, ease } },
    },
    mark: {
      initial: { rotate: 0, scale: 1, transition: { duration: 0.5, ease } },
      animate: {
        rotate: [-10, 12, -3, 0],
        scale: [0.58, 1.2, 0.98, 1],
        transition: { duration: 0.5, delay: 0.06, ease },
      },
    },
  } satisfies Record<string, Variants>,
} as const;

function IconComponent({ size, ...props }: UserRemove01Props) {
  const { controls } = useAnimateIconContext();
  const variants = getVariants(animations);

  return (
    <motion.svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      overflow="visible"
      {...props}
    >
      <motion.path
        d="M14.5 8C14.5 5.23858 12.2614 3 9.5 3C6.73858 3 4.5 5.23858 4.5 8C4.5 10.7614 6.73858 13 9.5 13C12.2614 13 14.5 10.7614 14.5 8Z"
        strokeLinecap="round"
        strokeLinejoin="round"
        variants={variants.person}
        initial="initial"
        animate={controls}
      />
      <motion.path
        d="M2.5 20C2.5 16.134 5.63401 13 9.5 13C10.775 13 11.9704 13.3409 13 13.9365"
        strokeLinecap="round"
        strokeLinejoin="round"
        variants={variants.person}
        initial="initial"
        animate={controls}
      />
      <motion.path
        d="M15.5 21L18.5 18M18.5 18L21.5 15M18.5 18L15.5 15M18.5 18L21.5 21"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{ transformBox: 'view-box', originX: 18.5 / 24, originY: 18 / 24 }}
        variants={variants.mark}
        initial="initial"
        animate={controls}
      />
    </motion.svg>
  );
}

function UserRemove01(props: UserRemove01Props) {
  return <IconWrapper icon={IconComponent} {...props} />;
}

export { animations, UserRemove01, UserRemove01 as UserRemove01Icon, type UserRemove01Props };
