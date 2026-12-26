import { afterEach, describe, expect, it, vi } from "vitest";
import { downloadConfigFile } from "./download-config";

describe("downloadConfigFile", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("downloads a file named config and defers revoking the object URL for mobile browsers", async () => {
    vi.useFakeTimers();
    const createObjectURL = vi.fn(() => "blob:spectre-config");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", { ...URL, createObjectURL, revokeObjectURL });

    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);

    downloadConfigFile("font-size = 16\n");

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const blob = (createObjectURL.mock.calls[0] as unknown as [Blob])[0];
    expect(await blob.text()).toBe("font-size = 16\n");

    const anchor = clickSpy.mock.contexts[0] as HTMLAnchorElement;
    expect(anchor.download).toBe("config");
    expect(anchor.href).toBe("blob:spectre-config");
    // Not revoked synchronously, otherwise mobile Safari can cancel the download.
    expect(revokeObjectURL).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1000);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:spectre-config");
  });
});
