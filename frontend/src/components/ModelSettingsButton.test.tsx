import { useNimiShell } from "../lib/nimi-shell-context";
import ModelSettingsButton from "./ModelSettingsButton";

jest.mock("../lib/nimi-shell-context", () => ({ useNimiShell: jest.fn() }));

const openCenter = jest.fn();
function click(slotId: "main" | "compare" | "image" | "locate", connected = true) {
  (useNimiShell as jest.Mock).mockReturnValue({
    shell: { openCenter },
    scope: connected ? {} : null,
  });
  const button = ModelSettingsButton({ slotId, children: "Choose" });
  button.props.onClick();
}

test.each(["main", "compare", "image", "locate"] as const)("edits only %s without launching generation", slotId => {
  openCenter.mockClear();
  click(slotId);
  expect(openCenter.mock.calls).toEqual([[{ section: "models", slotId }]]);
});

test("reconnects before editing models", () => {
  openCenter.mockClear();
  click("compare", false);
  expect(openCenter.mock.calls).toEqual([[{ section: "account" }]]);
});
