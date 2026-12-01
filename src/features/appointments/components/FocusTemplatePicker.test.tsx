import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FocusTemplatePicker } from "./FocusTemplatePicker";

const state = vi.hoisted(() => ({ update: vi.fn(), save: vi.fn() }));

vi.mock("./useFocusTemplates", () => ({
  useFocusTemplates: () => ({
    templates: [{
      id: "t1",
      name: "Grußwort",
      dashboard_contribution: "Grußwort",
      dashboard_contribution_minutes: 10,
      dashboard_dress_code: "Sakko",
      dashboard_focus: "compact",
      departure_buffer_minutes: 0,
    }, {
      id: "t2",
      name: "Impuls",
      dashboard_contribution: "Impuls",
      dashboard_contribution_minutes: 5,
      dashboard_dress_code: null,
      dashboard_focus: null,
      departure_buffer_minutes: null,
    }],
    loading: false,
    save: state.save,
    update: state.update,
  }),
}));

vi.mock("@/hooks/useResolvedUserRole", () => ({
  useResolvedUserRole: () => ({ isAdmin: true }),
}));

beforeEach(() => {
  state.update.mockReset();
  state.update.mockResolvedValue(undefined);
  HTMLElement.prototype.scrollIntoView = vi.fn();
});

describe("FocusTemplatePicker", () => {
  it("bearbeitet eine bestehende Vorlage und benennt sie um", async () => {
    render(<FocusTemplatePicker value={{ dashboard_contribution: "Aktuell" }} onApply={() => undefined} />);

    fireEvent.keyDown(screen.getByRole("combobox", { name: "Terminvorlage wählen" }), { key: "ArrowDown" });
    fireEvent.keyDown(await screen.findByRole("option", { name: "Grußwort" }), { key: "Enter" });

    const name = await screen.findByLabelText("Name der Vorlage");
    expect(name).toHaveValue("Grußwort");
    fireEvent.change(name, { target: { value: "Grußwort neu" } });
    fireEvent.change(screen.getByLabelText("Beitrag der Vorlage"), { target: { value: "Eigener Text" } });
    fireEvent.change(screen.getByLabelText("Abfahrtspuffer der Vorlage"), { target: { value: "15" } });
    fireEvent.click(screen.getByRole("button", { name: "Vorlage aktualisieren" }));

    await waitFor(() => expect(state.update).toHaveBeenCalledWith("t1", "Grußwort neu", {
      dashboard_contribution: "Eigener Text",
      dashboard_contribution_minutes: 10,
      dashboard_dress_code: "Sakko",
      dashboard_focus: "compact",
      departure_buffer_minutes: 15,
    }));
    expect(state.save).not.toHaveBeenCalled();
  });

  it("weist einen doppelten Namen beim Umbenennen ab", async () => {
    render(<FocusTemplatePicker value={{ dashboard_contribution: "Aktuell" }} onApply={() => undefined} />);

    fireEvent.keyDown(screen.getByRole("combobox", { name: "Terminvorlage wählen" }), { key: "ArrowDown" });
    fireEvent.keyDown(await screen.findByRole("option", { name: "Grußwort" }), { key: "Enter" });
    fireEvent.change(await screen.findByLabelText("Name der Vorlage"), { target: { value: "  impuls " } });

    expect(await screen.findByRole("alert")).toHaveTextContent("existiert bereits");
    expect(screen.getByRole("button", { name: "Vorlage aktualisieren" })).toBeDisabled();
  });
});
