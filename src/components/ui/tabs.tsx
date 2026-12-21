import * as React from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";

import { cn } from "@/lib/utils";
import { useLocation, useSearchParams } from "react-router-dom";

type TabNavigation = {
  param?: string;
  defaultValue?: string;
  values?: readonly string[];
  buildParams?: (current: URLSearchParams, value: string) => URLSearchParams;
};

export function tabNavigationParams(current: URLSearchParams, value: string, options: TabNavigation = {}) {
  if (options.buildParams) return options.buildParams(new URLSearchParams(current), value);
  const next = new URLSearchParams(current);
  const key = options.param ?? "tab";
  if (value === options.defaultValue) next.delete(key);
  else next.set(key, value);
  return next;
}

// Opt-in only: tabs that represent real pages or sections can share a URL.
// Temporary dialogs, filters and form steps keep their existing behavior.
export function useNavigationTab<T extends string>(param: string, fallback: T, values: readonly T[]) {
  const [params, setParams] = useSearchParams();
  const raw = params.get(param) as T | null;
  const value = raw && values.includes(raw) ? raw : fallback;
  const setValue = (next: T) => setParams(
    (current) => tabNavigationParams(current, next, { param, defaultValue: fallback }),
    { replace: true },
  );
  return [value, setValue] as const;
}

type TabsProps = React.ComponentPropsWithoutRef<typeof TabsPrimitive.Root> & { navigation?: TabNavigation };
type TabsNavigationContext = { href: (value: string) => string; value?: string; select: (value: string) => void };
const NavigationContext = React.createContext<TabsNavigationContext | null>(null);

const NavigationRoot = React.forwardRef<React.ElementRef<typeof TabsPrimitive.Root>, TabsProps & { navigation: TabNavigation }>(
  ({ navigation, value, defaultValue, onValueChange, children, ...props }, ref) => {
    const [params, setParams] = useSearchParams();
    const location = useLocation();
    const raw = params.get(navigation.param ?? "tab");
    const current = value ?? (raw && (!navigation.values || navigation.values.includes(raw)) ? raw : defaultValue);
    const options = { ...navigation, defaultValue: navigation.defaultValue ?? defaultValue };
    const select = (next: string) => {
      if (next === current) return;
      if (onValueChange) onValueChange(next);
      else setParams((previous) => tabNavigationParams(previous, next, options), { replace: true });
    };
    const href = (next: string) => {
      const search = tabNavigationParams(params, next, options).toString();
      return location.pathname + (search ? "?" + search : "") + location.hash;
    };
    return (
      <NavigationContext.Provider value={{ href, value: current, select }}>
        <TabsPrimitive.Root ref={ref} value={current} onValueChange={select} {...props}>
          {children}
        </TabsPrimitive.Root>
      </NavigationContext.Provider>
    );
  },
);
NavigationRoot.displayName = "NavigationRoot";

const Tabs = React.forwardRef<React.ElementRef<typeof TabsPrimitive.Root>, TabsProps>(
  ({ navigation, ...props }, ref) => navigation ? (
    <NavigationRoot ref={ref} navigation={navigation} {...props} />
  ) : (
    <NavigationContext.Provider value={null}>
      <TabsPrimitive.Root ref={ref} {...props} />
    </NavigationContext.Provider>
  ),
);
Tabs.displayName = TabsPrimitive.Root.displayName;

const TabsList = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.List
    ref={ref}
    className={cn(
      "inline-flex h-10 items-center justify-center rounded-md bg-muted p-1 text-muted-foreground",
      className,
    )}
    {...props}
  />
));
TabsList.displayName = TabsPrimitive.List.displayName;

const TabsTrigger = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, children, ...props }, ref) => {
  const navigation = React.useContext(NavigationContext);
  const classes = cn(
    "inline-flex items-center justify-center whitespace-nowrap rounded-sm px-3 py-1.5 text-sm font-medium ring-offset-background transition-all data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
    className,
  );
  if (!navigation || props.disabled || props.asChild) {
    return <TabsPrimitive.Trigger ref={ref} className={classes} {...props}>{children}</TabsPrimitive.Trigger>;
  }
  return (
    <TabsPrimitive.Trigger
      ref={ref}
      className={classes}
      {...props}
      asChild
      onMouseDown={(event) => {
        props.onMouseDown?.(event);
        // Don't select the tab in the original window for modified clicks.
        if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) event.preventDefault();
      }}
    >
      <a
        href={navigation.href(props.value)}
        onClick={(event) => {
          if (event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
            event.preventDefault();
            navigation.select(props.value);
          }
        }}
      >{children}</a>
    </TabsPrimitive.Trigger>
  );
});
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName;

const TabsContent = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Content
    ref={ref}
    className={cn(
      "mt-2 ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
      className,
    )}
    {...props}
  />
));
TabsContent.displayName = TabsPrimitive.Content.displayName;

export { Tabs, TabsList, TabsTrigger, TabsContent };
