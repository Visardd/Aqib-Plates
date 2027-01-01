import { ViewTransition } from "react";

/**
 * Templates remount on every navigation, so each page gets a soft blur-and-rise entrance
 * while the old one fades away. Browsers without the View Transitions API just navigate.
 */
export default function SiteTemplate({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition enter="page-enter" exit="page-exit" default="none">
      {children}
    </ViewTransition>
  );
}
