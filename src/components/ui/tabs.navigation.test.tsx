import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { Tabs, TabsContent, TabsList, TabsTrigger, tabNavigationParams } from "./tabs";

afterEach(cleanup);

function Sample() {
  const location = useLocation();
  return <>
    <output data-testid="location">{location.pathname}{location.search}</output>
    <Tabs navigation={{ param: "view", values: ["one", "two"] }} defaultValue="one">
      <TabsList><TabsTrigger value="one">One</TabsTrigger><TabsTrigger value="two">Two</TabsTrigger></TabsList>
      <TabsContent value="one">First</TabsContent>
      <TabsContent value="two">Second
        <Tabs defaultValue="local"><TabsList><TabsTrigger value="local">Local</TabsTrigger></TabsList></Tabs>
      </TabsContent>
    </Tabs>
  </>;
}

describe("navigation tabs", () => {
  it("retains unrelated query parameters and clears default values", () => {
    const original = new URLSearchParams("eventId=123&view=two");
    expect(tabNavigationParams(original, "one", { param: "view", defaultValue: "one" }).toString()).toBe("eventId=123");
    expect(original.toString()).toBe("eventId=123&view=two");
  });

  it("renders a deep link and opens the matching tab from the URL", () => {
    render(<MemoryRouter initialEntries={["/admin/events?eventId=123&view=two"]}><Sample /></MemoryRouter>);
    const two = screen.getByRole("tab", { name: "Two" });
    expect(two.getAttribute("href")).toBe("/admin/events?eventId=123&view=two");
    expect(two.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tab", { name: "Local" }).tagName).toBe("BUTTON");
  });

  it("keeps modified clicks from changing the original view and preserves normal clicks", () => {
    render(<MemoryRouter initialEntries={["/admin/events?eventId=123"]}><Sample /></MemoryRouter>);
    const two = screen.getByRole("tab", { name: "Two" });
    expect(two.getAttribute("href")).toBe("/admin/events?eventId=123&view=two");
    fireEvent.mouseDown(two, { button: 0, ctrlKey: true });
    expect(screen.getByTestId("location").textContent).toBe("/admin/events?eventId=123");
    fireEvent.click(two, { button: 0 });
    expect(screen.getByRole("tab", { name: "Two" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByTestId("location").textContent).toBe("/admin/events?eventId=123&view=two");
  });
});
