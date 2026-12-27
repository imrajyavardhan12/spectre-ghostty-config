"use client";

import { useId, useLayoutEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { flushSync } from "react-dom";
import { Check, ChevronsUpDown, AlertTriangle, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    Command,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
} from "@/components/ui/command";
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/components/ui/popover";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
    KEYBIND_ACTIONS,
    type KeybindAction,
    type ActionCategory
} from "@/lib/utils/keybind-validation";

interface ActionComboboxProps {
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    className?: string;
}

// Category display names and order
const CATEGORY_INFO: Record<ActionCategory, { label: string; order: number }> = {
    clipboard: { label: "Clipboard", order: 1 },
    font: { label: "Font", order: 2 },
    scroll: { label: "Scroll", order: 3 },
    selection: { label: "Selection", order: 4 },
    tab: { label: "Tab", order: 5 },
    split: { label: "Split", order: 6 },
    window: { label: "Window", order: 7 },
    system: { label: "System", order: 8 },
    text: { label: "Text/Input", order: 9 },
    basic: { label: "Basic", order: 10 },
};

/**
 * A list without a search field, so it takes focus itself: only then do the arrow keys work and does a screen
 * reader say which option is highlighted. cmdk always renders tabIndex -1, which Tab skips.
 */
function FocusedCommandList(props: ComponentProps<typeof CommandList>) {
    const ref = useRef<HTMLDivElement>(null);

    // An effect, because cmdk attaches a ref again whenever the highlight moves.
    useLayoutEffect(() => {
        const list = ref.current;
        if (!list) return;
        list.tabIndex = 0;
        list.focus();
    }, []);

    return <CommandList ref={ref} {...props} />;
}

// Group actions by category
function groupActionsByCategory(actions: KeybindAction[]): Map<ActionCategory, KeybindAction[]> {
    const groups = new Map<ActionCategory, KeybindAction[]>();

    for (const action of actions) {
        const existing = groups.get(action.category) || [];
        existing.push(action);
        groups.set(action.category, existing);
    }

    return groups;
}

export function ActionCombobox({
    value,
    onChange,
    placeholder = "Select action...",
    className
}: ActionComboboxProps) {
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState("");
    // When an action with paramOptions is selected, show the param picker
    const [pendingAction, setPendingAction] = useState<KeybindAction | null>(null);
    // For free-form param input
    const [paramInput, setParamInput] = useState("");
    const searchRef = useRef<HTMLInputElement>(null);
    const paramDescId = useId();

    // Filter actions based on search
    const filteredActions = useMemo(() => {
        if (!search) return KEYBIND_ACTIONS;

        const lower = search.toLowerCase();
        return KEYBIND_ACTIONS.filter(
            a => a.action.includes(lower) || a.description.toLowerCase().includes(lower)
        );
    }, [search]);

    // Group filtered actions by category
    const groupedActions = useMemo(() => {
        const groups = groupActionsByCategory(filteredActions);

        // Sort groups by category order
        const sortedEntries = Array.from(groups.entries()).sort(
            (a, b) => CATEGORY_INFO[a[0]].order - CATEGORY_INFO[b[0]].order
        );

        return new Map(sortedEntries);
    }, [filteredActions]);

    // Get selected action info
    const selectedAction = useMemo(() => {
        const actionName = value.split(":")[0].toLowerCase();
        return KEYBIND_ACTIONS.find(a => a.action === actionName);
    }, [value]);

    const handleSelect = (action: KeybindAction) => {
        if (action.hasParam) {
            if (action.paramOptions && action.paramOptions.length > 0) {
                // Show param options picker. Optional-param actions include a default/no-param choice.
                setPendingAction(action);
                setSearch("");
            } else if (action.paramRequired === false) {
                // Optional free-form param: default to no parameter.
                onChange(action.action);
                setOpen(false);
                setSearch("");
                setPendingAction(null);
            } else {
                // Free-form param input needed
                setPendingAction(action);
                setParamInput("");
                setSearch("");
            }
        } else {
            // No param needed, just set the action
            onChange(action.action);
            setOpen(false);
            setSearch("");
            setPendingAction(null);
        }
    };

    const handleParamSelect = (param: string) => {
        if (pendingAction) {
            onChange(`${pendingAction.action}:${param}`);
            setOpen(false);
            setPendingAction(null);
            setSearch("");
        }
    };

    const handleParamSubmit = () => {
        if (pendingAction && paramInput) {
            onChange(`${pendingAction.action}:${paramInput}`);
            setOpen(false);
            setPendingAction(null);
            setParamInput("");
        }
    };

    const handleBack = () => {
        // The search field has to be on the page before it can take focus from the Back button.
        flushSync(() => {
            setPendingAction(null);
            setParamInput("");
        });
        searchRef.current?.focus();
    };

    return (
        <Popover open={open} onOpenChange={(isOpen) => {
            setOpen(isOpen);
            if (!isOpen) {
                setPendingAction(null);
                setSearch("");
                setParamInput("");
            }
        }}>
            <PopoverTrigger asChild>
                <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={open}
                    aria-label={`Keybind action: ${value || placeholder}`}
                    className={cn(
                        "justify-between font-mono text-sm h-9",
                        !value && "text-muted-foreground",
                        className
                    )}
                >
                    <span className="truncate">
                        {value || placeholder}
                    </span>
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[400px] max-w-[calc(100vw-1rem)] p-0" align="start" collisionPadding={8}>
                {pendingAction ? (
                    // Back and Add stay outside Command, which takes the Enter key for the highlighted option.
                    <>
                        <div className="flex items-center border-b px-3 py-2">
                            <Button
                                variant="ghost"
                                size="sm"
                                className="h-6 px-2 mr-2"
                                onClick={handleBack}
                            >
                                ← Back
                            </Button>
                            <span className="font-mono text-sm">{pendingAction.action}</span>
                            <span className="text-muted-foreground ml-1">:</span>
                        </div>

                        {pendingAction.paramOptions ? (
                            // Fixed options to choose from
                            <Command shouldFilter={false}>
                                <FocusedCommandList
                                    label={`Options for ${pendingAction.action}`}
                                    className="max-h-[250px] outline-none"
                                >
                                    <CommandGroup heading={pendingAction.paramDesc || "Select option"}>
                                        {pendingAction.paramRequired === false && (
                                            <CommandItem
                                                value="__default__"
                                                onSelect={() => {
                                                    onChange(pendingAction.action);
                                                    setOpen(false);
                                                    setPendingAction(null);
                                                    setSearch("");
                                                }}
                                                className="font-mono"
                                            >
                                                <Check
                                                    className={cn(
                                                        "mr-2 h-4 w-4",
                                                        value === pendingAction.action ? "opacity-100" : "opacity-0"
                                                    )}
                                                />
                                                default
                                            </CommandItem>
                                        )}
                                        {pendingAction.paramOptions.map((option) => (
                                            <CommandItem
                                                key={option}
                                                value={option}
                                                onSelect={() => handleParamSelect(option)}
                                                className="font-mono"
                                            >
                                                <Check
                                                    className={cn(
                                                        "mr-2 h-4 w-4",
                                                        value === `${pendingAction.action}:${option}` ? "opacity-100" : "opacity-0"
                                                    )}
                                                />
                                                {option}
                                            </CommandItem>
                                        ))}
                                    </CommandGroup>
                                </FocusedCommandList>
                            </Command>
                        ) : (
                            // Free-form input
                            <div className="p-3 space-y-2">
                                <p id={paramDescId} className="text-xs text-muted-foreground">{pendingAction.paramDesc}</p>
                                <div className="flex gap-2">
                                    <Input
                                        autoFocus
                                        value={paramInput}
                                        onChange={(e) => setParamInput(e.target.value)}
                                        placeholder="Enter value..."
                                        aria-label={`Value for ${pendingAction.action}`}
                                        aria-describedby={paramDescId}
                                        className="font-mono text-sm h-8"
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter") {
                                                e.preventDefault();
                                                handleParamSubmit();
                                            }
                                        }}
                                    />
                                    <Button
                                        size="sm"
                                        className="h-8"
                                        onClick={handleParamSubmit}
                                        disabled={!paramInput}
                                    >
                                        Add
                                    </Button>
                                </div>
                            </div>
                        )}
                    </>
                ) : (
                    // Normal action picker
                    <Command shouldFilter={false}>
                        <CommandInput
                            ref={searchRef}
                            placeholder="Search actions..."
                            value={search}
                            onValueChange={setSearch}
                        />
                        <CommandList className="max-h-[300px]">
                            <CommandEmpty>No action found.</CommandEmpty>

                            {Array.from(groupedActions.entries()).map(([category, actions]) => (
                                <CommandGroup
                                    key={category}
                                    heading={CATEGORY_INFO[category].label}
                                >
                                    {actions.map((action) => (
                                        <CommandItem
                                            key={action.action}
                                            value={action.action}
                                            onSelect={() => handleSelect(action)}
                                            className="flex flex-col items-start py-2"
                                        >
                                            <div className="flex items-center w-full gap-2">
                                                <Check
                                                    className={cn(
                                                        "h-4 w-4 shrink-0",
                                                        selectedAction?.action === action.action
                                                            ? "opacity-100"
                                                            : "opacity-0"
                                                    )}
                                                />
                                                <span className="font-mono text-sm">{action.action}</span>

                                                {/* Badges */}
                                                <div className="flex items-center gap-1 ml-auto">
                                                    {action.hasParam && (
                                                        <Badge variant="secondary" className="text-[10px] px-1 py-0 flex items-center gap-0.5">
                                                            {action.paramRequired === false
                                                                ? "optional"
                                                                : action.paramOptions
                                                                    ? "options"
                                                                    : "param"}
                                                            <ChevronRight className="h-3 w-3" />
                                                        </Badge>
                                                    )}
                                                    {action.platform && (
                                                        <Badge variant="outline" className="text-[10px] px-1 py-0">
                                                            {action.platform}
                                                        </Badge>
                                                    )}
                                                    {action.deprecated && (
                                                        <AlertTriangle className="h-3 w-3 text-warning" />
                                                    )}
                                                </div>
                                            </div>

                                            {/* Description */}
                                            <p className="text-xs text-muted-foreground ml-6 mt-0.5 line-clamp-1">
                                                {action.description}
                                            </p>
                                        </CommandItem>
                                    ))}
                                </CommandGroup>
                            ))}
                        </CommandList>
                    </Command>
                )}
            </PopoverContent>
        </Popover>
    );
}
