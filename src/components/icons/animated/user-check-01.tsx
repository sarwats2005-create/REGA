'use client';

import * as React from 'react';
import { motion, type Variants } from 'motion/react';

import { getVariants, useAnimateIconContext, IconWrapper, type IconProps } from '@animate-ui/react/icons';

// From hugeicons-animated "user-check-01" (MIT), moved to the Animate UI icon wrapper used by every icon here.
type UserCheck01Props = IconProps<keyof typeof animations>;

const ease = [0.23, 1, 0.32, 1] as const;

const animations = {
  default: {
    user: {
      initial: { y: 0, transition: { duration: 0.5, ease } },
      animate: { y: [0, -1.1, 0.45, 0], transition: { duration: 0.5, ease } },
    },
    check: {
      initial: { scale: 1, pathLength: 1, transition: { duration: 0.3, ease } },
      animate: {
        scale: [1, 0.72, 1.13, 0.97, 1],
        pathLength: [1, 0.05, 1, 1, 1],
        transition: { duration: 0.58, delay: 0.04, times: [0, 0.16, 0.6, 0.82, 1], ease },
      },
    },
  } satisfies Record<string, Variants>,
} as const;

function IconComponent({ size, ...props }: UserCheck01Props) {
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
        d="M15 8C15 5.23858 12.7614 3 10 3C7.23858 3 5 5.23858 5 8C5 10.7614 7.23858 13 10 13C12.7614 13 15 10.7614 15 8Z"
        strokeLinecap="round"
        strokeLinejoin="round"
        variants={variants.user}
        initial="initial"
        animate={controls}
      />
      <motion.path
        d="M3 20C3 16.134 6.13401 13 10 13C11.9587 13 13.7295 13.8045 15 15.101"
        strokeLinecap="round"
        strokeLinejoin="round"
        variants={variants.user}
        initial="initial"
        animate={controls}
      />
      <motion.path
        d="M13 18.5C13 18.5 14.3485 19.0067 15 21C15 21 18.1765 16 21 15"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{ transformBox: 'view-box', originX: 17 / 24, originY: 18 / 24 }}
        variants={variants.check}
        initial="initial"
        animate={controls}
      />
    </motion.svg>
  );
}

function UserCheck01(props: UserCheck01Props) {
  return <IconWrapper icon={IconComponent} {...props} />;
}

export { animations, UserCheck01, UserCheck01 as UserCheck01Icon, type UserCheck01Props };
