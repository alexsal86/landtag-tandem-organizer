import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  interface MockChannel {
    name: string;
    filters: string[];
    handlers: Array<() => void>;
    on: (event: string, config: { filter: string }, handler: () => void) => MockChannel;
    subscribe: () => MockChannel;
  }
  const channels: MockChannel[] = [];
  const createChannel = (name: string) => {
    const channel = {
      name,
      filters: [] as string[],
      handlers: [] as Array<() => void>,
    } as MockChannel;
    channel.on = (_event, config, handler) => {
      channel.filters.push(config.filter);
      channel.handlers.push(handler);
      return channel;
    };
    channel.subscribe = () => channel;
    channels.push(channel);
    return channel;
  };
  return { channels, createChannel, removeChannel: vi.fn() };
});

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { channel: mocks.createChannel, removeChannel: mocks.removeChannel },
}));

import {
  DECISION_CHILD_TABLES,
  MAX_DECISION_CHILD_FILTER_IDS,
  decisionChildRealtimeFilter,
  useDecisionChildRealtime,
} from "./useDecisionChildRealtime";

const TENANT = "mandant-1";
const FILTER = "decision_id=in.(entscheidung-a,entscheidung-b)";

function renderChildRealtime(
  options: {
    tenantId?: string;
    decisionIds?: string[];
    enabled?: boolean;
    onChange: () => void;
  },
) {
  return renderHook(() =>
    useDecisionChildRealtime({
      tenantId: TENANT,
      decisionIds: ["entscheidung-a", "entscheidung-b"],
      enabled: true,
      ...options,
    }),
  );
}

describe("decisionChildRealtimeFilter", () => {
  it("abonniert ohne bekannte Entscheidungs-IDs nicht", () => {
    expect(decisionChildRealtimeFilter([])).toBeNull();
  });

  it("filtert auf die geladenen IDs und entfernt Duplikate", () => {
    expect(decisionChildRealtimeFilter(["zweite", "erste", "erste"])).toBe("decision_id=in.(zweite,erste)");
  });

  it("nutzt den Filter bis zur Obergrenze", () => {
    const ids = Array.from({ length: MAX_DECISION_CHILD_FILTER_IDS }, (_, index) => `id-${index}`);
    expect(decisionChildRealtimeFilter(ids)).toBe(`decision_id=in.(${ids.join(",")})`);
  });

  it("abonniert oberhalb der Obergrenze bewusst nicht", () => {
    const ids = Array.from({ length: MAX_DECISION_CHILD_FILTER_IDS + 1 }, (_, index) => `id-${index}`);
    expect(decisionChildRealtimeFilter(ids)).toBeNull();
  });
});

describe("useDecisionChildRealtime channels", () => {
  beforeEach(() => {
    mocks.channels.length = 0;
    mocks.removeChannel.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("teilt einen Kanal, wenn zwei Ansichten dieselben IDs abonnieren, und entprellt je Ansicht", () => {
    vi.useFakeTimers();
    const firstChange = vi.fn();
    const secondChange = vi.fn();

    const first = renderChildRealtime({ onChange: firstChange });
    const second = renderChildRealtime({ onChange: secondChange });

    expect(mocks.channels).toHaveLength(1);
    const channel = mocks.channels[0];
    expect(channel.filters).toEqual(DECISION_CHILD_TABLES.map(() => FILTER));

    act(() => {
      channel.handlers[0]();
      channel.handlers[0]();
      vi.advanceTimersByTime(250);
    });
    expect(firstChange).toHaveBeenCalledTimes(1);
    expect(secondChange).toHaveBeenCalledTimes(1);

    first.unmount();
    expect(mocks.removeChannel).not.toHaveBeenCalled();

    act(() => {
      channel.handlers[1]();
      vi.advanceTimersByTime(250);
    });
    expect(secondChange).toHaveBeenCalledTimes(2);

    second.unmount();
    expect(mocks.removeChannel).toHaveBeenCalledExactlyOnceWith(channel);
  });

  it("trennt Kanäle nach Mandant und Filter", () => {
    const noop = vi.fn();
    const first = renderChildRealtime({ onChange: noop });
    const otherTenant = renderChildRealtime({ tenantId: "mandant-2", onChange: noop });
    const otherIds = renderChildRealtime({ decisionIds: ["entscheidung-c"], onChange: noop });

    expect(mocks.channels).toHaveLength(3);
    expect(new Set(mocks.channels.map(channel => channel.name)).size).toBe(3);

    first.unmount();
    otherTenant.unmount();
    otherIds.unmount();
    expect(mocks.removeChannel).toHaveBeenCalledTimes(3);
  });

  it("abonniert ohne IDs oder bei deaktivierter Ansicht keinen Kanal", () => {
    const noop = vi.fn();
    const empty = renderChildRealtime({ decisionIds: [], onChange: noop });
    const disabled = renderChildRealtime({ enabled: false, onChange: noop });
    const withoutTenant = renderChildRealtime({ tenantId: undefined, onChange: noop });

    expect(mocks.channels).toHaveLength(0);

    empty.unmount();
    disabled.unmount();
    withoutTenant.unmount();
    expect(mocks.removeChannel).not.toHaveBeenCalled();
  });
});
