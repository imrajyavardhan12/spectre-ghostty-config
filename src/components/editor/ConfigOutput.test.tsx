import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  ClipboardStatusNotice,
  ConfigActions,
  ConfigFileContent,
  ConfigOutput,
} from "./ConfigOutput";
import { useConfigStore } from "@/lib/store/config-store";
import { downloadConfigFile } from "@/lib/utils/download-config";

vi.mock("@/lib/utils/download-config", () => ({
  downloadConfigFile: vi.fn(),
}));

const writeText = vi.fn<(text: string) => Promise<void>>();

beforeEach(() => {
  vi.useFakeTimers();
  writeText.mockReset();
  vi.mocked(downloadConfigFile).mockReset();
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  act(() => {
    useConfigStore.getState().resetAll();
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("ConfigActions", () => {
  it("copies the generated config and resets the copied state after two seconds", async () => {
    act(() => {
      useConfigStore.getState().setValue("font-size", 16);
    });
    writeText.mockResolvedValue(undefined);
    const onClipboardStatus = vi.fn();
    render(<ConfigActions onClipboardStatus={onClipboardStatus} />);

    const copyButton = screen.getByRole("button", { name: "Copy" });
    fireEvent.click(copyButton);
    await act(async () => {
      await Promise.resolve();
    });

    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("font-size = 16"));
    expect(screen.getByRole("button", { name: "Copied!" })).toBe(copyButton);
    expect(copyButton).toHaveTextContent("Copied!");
    expect(onClipboardStatus).toHaveBeenLastCalledWith({
      message: "Config copied to the clipboard",
      isError: false,
    });

    act(() => {
      vi.advanceTimersByTime(2000);
    });

    expect(screen.getByRole("button", { name: "Copy" })).toHaveTextContent("Copy");
    expect(onClipboardStatus).toHaveBeenLastCalledWith(null);
  });

  it("reports a clipboard failure for eight seconds without showing a copied state", async () => {
    writeText.mockRejectedValue(new Error("clipboard permission denied"));
    const onClipboardStatus = vi.fn();
    render(<ConfigActions onClipboardStatus={onClipboardStatus} />);

    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByRole("button", { name: "Copy" })).not.toHaveTextContent("Copied!");
    expect(onClipboardStatus).toHaveBeenLastCalledWith({
      message: "Couldn’t copy to the clipboard. Select the config below and copy it instead.",
      isError: true,
    });

    act(() => {
      vi.advanceTimersByTime(7999);
    });
    expect(onClipboardStatus).toHaveBeenLastCalledWith({
      message: "Couldn’t copy to the clipboard. Select the config below and copy it instead.",
      isError: true,
    });

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onClipboardStatus).toHaveBeenLastCalledWith(null);
  });

  it("downloads the generated config file", () => {
    act(() => {
      useConfigStore.getState().setValue("font-size", 16);
    });
    render(<ConfigActions />);

    fireEvent.click(screen.getByRole("button", { name: "Download" }));

    expect(downloadConfigFile).toHaveBeenCalledWith(expect.stringContaining("font-size = 16"));
  });

  it("disables sharing until there is something to share, then copies the share link", async () => {
    writeText.mockResolvedValue(undefined);
    const { rerender } = render(<ConfigActions />);
    expect(screen.getByRole("button", { name: "Share" })).toBeDisabled();

    act(() => {
      useConfigStore.getState().setValue("font-size", 16);
    });
    rerender(<ConfigActions />);
    expect(screen.getByRole("button", { name: "Share" })).toBeEnabled();

    const shareButton = screen.getByRole("button", { name: "Share" });
    fireEvent.click(shareButton);
    await act(async () => {
      await Promise.resolve();
    });

    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("/share/custom-config?c="));
    expect(screen.getByRole("button", { name: "Link Copied!" })).toBe(shareButton);
    expect(shareButton).toHaveTextContent("Link Copied!");
  });

  it("reports a share link that couldn't be copied", async () => {
    act(() => {
      useConfigStore.getState().setValue("font-size", 16);
    });
    writeText.mockRejectedValue(new Error("clipboard permission denied"));
    const onClipboardStatus = vi.fn();
    render(<ConfigActions onClipboardStatus={onClipboardStatus} />);

    fireEvent.click(screen.getByRole("button", { name: "Share" }));
    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByRole("button", { name: "Share" })).not.toHaveTextContent("Link Copied!");
    expect(onClipboardStatus).toHaveBeenLastCalledWith({
      message: "Couldn’t copy the share link. Check clipboard permission and try again.",
      isError: true,
    });
  });

  it.each(["succeeds", "fails"])("keeps the newer result when an older copy %s late", async (outcome) => {
    act(() => {
      useConfigStore.getState().setValue("font-size", 16);
    });
    const older = Promise.withResolvers<void>();
    writeText.mockReturnValueOnce(older.promise).mockResolvedValueOnce(undefined);
    const onClipboardStatus = vi.fn();
    render(<ConfigActions onClipboardStatus={onClipboardStatus} />);

    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    fireEvent.click(screen.getByRole("button", { name: "Share" }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByRole("button", { name: "Link Copied!" })).toBeInTheDocument();

    await act(async () => {
      if (outcome === "succeeds") older.resolve();
      else older.reject(new Error("clipboard permission denied"));
      await Promise.resolve();
    });

    expect(screen.getByRole("button", { name: "Link Copied!" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy" })).toBeInTheDocument();
    expect(onClipboardStatus).toHaveBeenCalledTimes(1);
    expect(onClipboardStatus).toHaveBeenLastCalledWith({
      message: "Share link copied to the clipboard",
      isError: false,
    });
  });

  it("keeps icon-only actions named for assistive technology in compact mode", () => {
    render(<ConfigActions compact />);

    expect(screen.getByRole("button", { name: "Copy" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Share" })).toBeInTheDocument();
  });
});

describe("ConfigFileContent", () => {
  it("shows the empty state until a setting is changed", () => {
    render(<ConfigFileContent showActions={false} />);

    expect(screen.getByRole("region", { name: "Generated config" })).toBeInTheDocument();
    expect(screen.getByText("No modifications yet")).toBeInTheDocument();
    expect(screen.getByText("~/.config/ghostty/config")).toBeInTheDocument();
  });

  it("renders line numbers and the generated setting lines", () => {
    act(() => {
      useConfigStore.getState().setValue("font-size", 16);
    });
    render(<ConfigFileContent showActions={false} />);

    const region = screen.getByRole("region", { name: "Generated config" });
    expect(region).toHaveTextContent("font-size = 16");

    const lineCount = useConfigStore.getState().exportConfig().split("\n").length;
    const lineNumbers = Array.from(region.querySelectorAll("pre [aria-hidden]"), (el) => el.textContent);
    expect(lineNumbers).toEqual(Array.from({ length: lineCount }, (_, i) => String(i + 1)));
  });

  it("shows a copy failure above the config, then clears it", async () => {
    writeText.mockRejectedValue(new Error("clipboard permission denied"));
    render(<ConfigFileContent />);

    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByRole("status")).toHaveTextContent("Couldn’t copy to the clipboard.");

    act(() => {
      vi.advanceTimersByTime(8000);
    });
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("shows warnings for settings that need a newer Ghostty than the selected target", () => {
    act(() => {
      useConfigStore.getState().setTargetVersion("1.3.1");
      useConfigStore.getState().setValue("drag-handle", "always");
    });
    render(<ConfigFileContent showActions={false} />);

    expect(
      screen.getByText(/1 option requires Ghostty newer than 1\.3\.1: drag-handle/)
    ).toBeInTheDocument();
  });
});

describe("ConfigOutput", () => {
  it("shows the changed setting count and opens the generated config sheet", () => {
    act(() => {
      useConfigStore.getState().setValue("font-size", 16);
    });
    render(<ConfigOutput />);

    const trigger = screen.getByRole("button", { name: "View Config" });
    expect(trigger).toHaveTextContent("1");

    fireEvent.click(trigger);

    expect(screen.getByRole("dialog", { name: "Generated Config" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Generated config" })).toHaveTextContent("font-size = 16");
  });

  it("hands off opening to the caller when onOpen is provided", () => {
    const onOpen = vi.fn();
    render(<ConfigOutput onOpen={onOpen} />);

    const trigger = screen.getByRole("button", { name: "View Config" });
    fireEvent.click(trigger);

    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith(trigger);
    expect(screen.queryByRole("dialog", { name: "Generated Config" })).not.toBeInTheDocument();
  });
});

describe("ClipboardStatusNotice", () => {
  it("keeps a live status region mounted and shows only errors on screen", () => {
    const { rerender } = render(<ClipboardStatusNotice status={null} />);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();

    rerender(
      <ClipboardStatusNotice
        status={{ message: "Couldn’t copy to the clipboard.", isError: true }}
      />
    );
    expect(screen.getByRole("status")).toHaveTextContent("Couldn’t copy to the clipboard.");
    expect(screen.getByRole("status")).not.toHaveClass("sr-only");

    rerender(<ClipboardStatusNotice status={{ message: "Config copied to the clipboard", isError: false }} />);
    expect(screen.getByRole("status")).toHaveTextContent("Config copied to the clipboard");
    expect(screen.getByRole("status")).toHaveClass("sr-only");
  });
});
