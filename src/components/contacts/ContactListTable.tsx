import { useVirtualRows } from "@/components/shared/VirtualList";
import React, { useLayoutEffect, useRef, useState } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { Checkbox } from "@/components/ui/checkbox";
import { Mail, Phone, CalendarDays, User, ChevronUp, ChevronDown, Clock } from "lucide-react";
import { TopicDisplay } from "@/components/topics/TopicSelector";
import { Contact } from "@/hooks/useInfiniteContacts";
import { getGenderLabel } from "./hooks/useContactsViewState";
import { getInitials } from "./utils/contactFormatters";
import { getContactAvatarColor } from "./utils/avatarColors";
import { format } from "date-fns";
import { de } from "date-fns/locale";
import { notify } from "@/lib/notify";
import { InlineActionFeedback, useInlineActionFeedback } from "@/components/ui/inline-action-feedback";
import { ContactFavoriteStar } from "./ContactFavoriteStar";

interface ContactListTableProps {
  contacts: Contact[];
  sortColumn: string | null;
  sortDirection: "asc" | "desc";
  onSort: (column: string) => void;
  onContactClick: (id: string) => void;
  onToggleFavorite: (id: string, val: boolean) => Promise<boolean>;
  isSelectionMode: boolean;
  selectedContactIds: Set<string>;
  onToggleSelection: (id: string) => void;
  footer?: React.ReactNode;
  scrollContainer?: HTMLDivElement | null;
}

function SortableTableHead({ children, sortKey, sortColumn, sortDirection, onSort, className = "" }: {
  children: React.ReactNode; sortKey: string; sortColumn: string | null; sortDirection: "asc" | "desc"; onSort: (col: string) => void; className?: string;
}) {
  const ariaSort = sortColumn === sortKey ? (sortDirection === "asc" ? "ascending" : "descending") : "none";

  return (
    <TableHead aria-sort={ariaSort} className={className}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className="flex w-full items-center gap-1 rounded-sm px-1 py-1 text-left text-inherit transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
      >
        <span>{children}</span>
        <div className="flex flex-col gap-0" aria-hidden="true">
          <ChevronUp className={`h-3 w-3 transition-colors ${sortColumn === sortKey && sortDirection === "asc" ? "text-primary" : "text-muted-foreground/40"}`} />
          <ChevronDown className={`-mt-0.5 h-3 w-3 transition-colors ${sortColumn === sortKey && sortDirection === "desc" ? "text-primary" : "text-muted-foreground/40"}`} />
        </div>
      </button>
    </TableHead>
  );
}

function splitName(name: string): { firstName: string; lastName: string } {
  const parts = name.trim().split(/\s+/);
  if (parts.length <= 1) return { firstName: parts[0] || "", lastName: "" };
  return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
}

export function ContactListTable({
  contacts, sortColumn, sortDirection, onSort, onContactClick, onToggleFavorite,
  isSelectionMode, selectedContactIds, onToggleSelection, footer, scrollContainer,
}: ContactListTableProps) {
  const [splitNameMode, setSplitNameMode] = useState(() => {
    try { return localStorage.getItem("contacts-split-name") === "true"; } catch { return false; }
  });
  const [showSalutation, setShowSalutation] = useState(() => {
    try { return localStorage.getItem("contacts-show-salutation") === "true"; } catch { return false; }
  });
  const [orgColumn, setOrgColumn] = useState(() => {
    try { return localStorage.getItem("contacts-org-column") === "true"; } catch { return false; }
  });
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const { message: copyFeedback, show: showCopyFeedback } = useInlineActionFeedback();
  const copyContactValue = async (event: React.MouseEvent, contactId: string, field: string, value: string) => {
    event.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(`${contactId}:${field}`);
      showCopyFeedback("Kopiert");
    } catch {
      notify.error("Kopieren fehlgeschlagen", { description: "Der Wert konnte nicht kopiert werden." });
    }
  };

  const tableWrapperRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  const [scrollMargin, setScrollMargin] = useState(0);
  const virtual = contacts.length > 40;
  const rows = useVirtualRows(contacts, () => virtual ? (scrollContainer ?? tableWrapperRef.current) : null, 44, (contact) => contact.id, 6, scrollMargin);
  const windowRows = rows.getVirtualItems();
  const visibleRows = virtual ? windowRows : contacts.map((_, index) => ({ index }));
  const topSpace = windowRows.length ? windowRows[0].start - scrollMargin : 0;
  const lastRow = windowRows.at(-1);
  const bottomSpace = rows.getTotalSize() - (lastRow ? lastRow.end - scrollMargin : 0);
  const colSpan = 5 + Number(isSelectionMode) + Number(orgColumn) + Number(splitNameMode);

  useLayoutEffect(() => {
    const body = bodyRef.current;
    const scroll = scrollContainer ?? tableWrapperRef.current;
    const header = body?.previousElementSibling;
    if (!body || !scroll || !header || !virtual) return;
    const measure = () => setScrollMargin(body.getBoundingClientRect().top - scroll.getBoundingClientRect().top + scroll.scrollTop);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    if (scrollContainer && scroll.firstElementChild) {
      observer.observe(scroll.firstElementChild);
    }
    return () => observer.disconnect();
  }, [virtual, scrollContainer]);

  const toggleSplitName = () => {
    const next = !splitNameMode;
    setSplitNameMode(next);
    try { localStorage.setItem("contacts-split-name", String(next)); } catch { /* Preferences remain usable when storage is unavailable. */ }
  };
  const toggleSalutation = () => {
    const next = !showSalutation;
    setShowSalutation(next);
    try { localStorage.setItem("contacts-show-salutation", String(next)); } catch { /* Preferences remain usable when storage is unavailable. */ }
  };
  const toggleOrgColumn = () => {
    const next = !orgColumn;
    setOrgColumn(next);
    try { localStorage.setItem("contacts-org-column", String(next)); } catch { /* Preferences remain usable when storage is unavailable. */ }
  };

  return (
    <div ref={tableWrapperRef} className={virtual && !scrollContainer ? "max-h-[65vh] overflow-auto [&>div]:overflow-visible" : "[&>div]:overflow-visible"}>
      <Table>
        <TableHeader>
          <TableRow>
            {isSelectionMode && (
              <TableHead className="w-10 px-2 sticky top-0 z-20 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80"></TableHead>
            )}
            <TableHead className="w-10 px-2 sticky top-0 z-20 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80"></TableHead>
            {splitNameMode ? (
              <>
                <SortableTableHead sortKey="name" sortColumn={sortColumn} sortDirection={sortDirection} onSort={onSort} className="sticky top-0 z-20 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
                  <span>Vorname</span>
                </SortableTableHead>
                <SortableTableHead sortKey="name" sortColumn={sortColumn} sortDirection={sortDirection} onSort={onSort} className="sticky top-0 z-20 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
                  <span>Nachname</span>
                </SortableTableHead>
              </>
            ) : (
              <SortableTableHead sortKey="name" sortColumn={sortColumn} sortDirection={sortDirection} onSort={onSort} className="sticky top-0 z-20 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">Name</SortableTableHead>
            )}
            {orgColumn && (
              <SortableTableHead sortKey="organization" sortColumn={sortColumn} sortDirection={sortDirection} onSort={onSort} className="sticky top-0 z-20 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">Organisation</SortableTableHead>
            )}
            <SortableTableHead sortKey="email" sortColumn={sortColumn} sortDirection={sortDirection} onSort={onSort} className="sticky top-0 z-20 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">Kontakt</SortableTableHead>
            <SortableTableHead sortKey="address" sortColumn={sortColumn} sortDirection={sortDirection} onSort={onSort} className="sticky top-0 z-20 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">Adresse</SortableTableHead>
            <TableHead className="w-44 sticky top-0 z-20 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  className="flex items-center gap-1 rounded-sm px-1 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
                  onClick={toggleSplitName}
                  role="switch"
                  aria-checked={splitNameMode}
                  aria-label="Vor-/Nachname aufteilen"
                  title="Vor-/Nachname aufteilen"
                >
                  <span aria-hidden="true" className={`inline-flex h-3.5 w-6 shrink-0 items-center rounded-full p-0.5 transition-colors ${splitNameMode ? "bg-primary" : "bg-input"}`}>
                    <span className={`h-2.5 w-2.5 rounded-full bg-background shadow-sm transition-transform ${splitNameMode ? "translate-x-2.5" : "translate-x-0"}`} />
                  </span>
                  <span className="text-[10px]">V/N</span>
                </button>
                <button
                  type="button"
                  className="flex items-center gap-1 rounded-sm px-1 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
                  onClick={toggleSalutation}
                  role="switch"
                  aria-checked={showSalutation}
                  aria-label="Anrede inline anzeigen"
                  title="Anrede inline anzeigen"
                >
                  <span aria-hidden="true" className={`inline-flex h-3.5 w-6 shrink-0 items-center rounded-full p-0.5 transition-colors ${showSalutation ? "bg-primary" : "bg-input"}`}>
                    <span className={`h-2.5 w-2.5 rounded-full bg-background shadow-sm transition-transform ${showSalutation ? "translate-x-2.5" : "translate-x-0"}`} />
                  </span>
                  <span className="text-[10px]">Hr/Fr</span>
                </button>
                <button
                  type="button"
                  className="flex items-center gap-1 rounded-sm px-1 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
                  onClick={toggleOrgColumn}
                  role="switch"
                  aria-checked={orgColumn}
                  aria-label="Organisation als eigene Spalte"
                  title="Organisation als eigene Spalte"
                >
                  <span aria-hidden="true" className={`inline-flex h-3.5 w-6 shrink-0 items-center rounded-full p-0.5 transition-colors ${orgColumn ? "bg-primary" : "bg-input"}`}>
                    <span className={`h-2.5 w-2.5 rounded-full bg-background shadow-sm transition-transform ${orgColumn ? "translate-x-2.5" : "translate-x-0"}`} />
                  </span>
                  <span className="text-[10px]">Org</span>
                </button>
              </div>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody ref={bodyRef}>
          {virtual && topSpace > 0 && <tr aria-hidden="true"><td colSpan={colSpan} style={{ height: topSpace, padding: 0 }} /></tr>}
          {visibleRows.map(({ index }) => {
            const contact = contacts[index];
            const { firstName, lastName } = splitName(contact.name);
            const salutationPrefix = showSalutation && contact.contact_type !== "organization"
              ? (getGenderLabel(contact.gender ?? undefined) ? getGenderLabel(contact.gender ?? undefined) + " " : "")
              : "";
            const orgInline = !orgColumn && contact.contact_type !== "organization" && contact.organization;

            return (
              <TableRow key={contact.id} data-index={index} ref={virtual ? rows.measureElement : undefined} className="cursor-pointer hover:bg-muted/50 h-11" onClick={() => onContactClick(contact.id)}>
                {isSelectionMode && (
                  <TableCell className="px-2 py-1" onClick={(e) => e.stopPropagation()}>
                    <Checkbox
                      checked={selectedContactIds.has(contact.id)}
                      onCheckedChange={() => onToggleSelection(contact.id)}
                      aria-label={`${contact.name} auswählen`}
                    />
                  </TableCell>
                )}
                {/* Avatar + Star */}
                <TableCell className="px-2 py-1">
                  <div className="relative inline-block">
                    <Avatar className="h-7 w-7">
                      <AvatarImage src={contact.avatar_url ?? undefined} />
                      <AvatarFallback className={`${getContactAvatarColor(contact.id || contact.name)} text-[10px]`}>{getInitials(contact.name)}</AvatarFallback>
                    </Avatar>
                    <ContactFavoriteStar
                      contact={contact}
                      onToggle={onToggleFavorite}
                      className="absolute -top-1 -right-1.5 z-10"
                      buttonClassName="rounded-full p-0 hover:scale-110"
                      iconClassName="h-3 w-3"
                      feedbackClassName="absolute left-full top-1/2 z-20 ml-1.5 -translate-y-1/2 rounded-md border border-border bg-popover px-1.5 py-0.5 text-[10px] text-foreground shadow-sm"
                    />
                  </div>
                </TableCell>

                {/* Name */}
                {splitNameMode ? (
                  <>
                    <TableCell className="py-1">
                      <span className="text-sm truncate block max-w-[140px]">{salutationPrefix}{firstName}</span>
                      {orgInline && <span className="text-xs text-muted-foreground truncate block max-w-[140px]">{contact.organization}</span>}
                    </TableCell>
                    <TableCell className="py-1">
                      <HoverCard openDelay={200} closeDelay={100}>
                        <HoverCardTrigger asChild>
                          <span className="text-sm font-semibold truncate block max-w-[140px] underline-offset-2 hover:underline">{lastName}</span>
                        </HoverCardTrigger>
                        <HoverCardContent align="start" className="w-80 space-y-3">
                          <div>
                            <p className="font-semibold leading-tight">{contact.name}</p>
                            <p className="text-sm text-muted-foreground">{contact.role || contact.organization || "Keine Rolle hinterlegt"}</p>
                          </div>
                          <div className="space-y-1.5 text-sm">
                            {contact.birthday && <div className="flex items-center gap-2"><CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />{format(new Date(contact.birthday), "dd.MM.yyyy", { locale: de })}</div>}
                            {contact.last_contact && <div className="flex items-center gap-2"><Clock className="h-3.5 w-3.5 text-muted-foreground" />Letzter Kontakt: {format(new Date(contact.last_contact), "dd.MM.yyyy", { locale: de })}</div>}
                            {contact.notes && <p className="text-muted-foreground line-clamp-2">{contact.notes}</p>}
                          </div>
                          <TopicDisplay topicIds={contact.topic_ids ?? []} maxDisplay={4} />
                        </HoverCardContent>
                      </HoverCard>
                    </TableCell>
                  </>
                ) : (
                  <TableCell className="py-1">
                    <HoverCard openDelay={200} closeDelay={100}>
                      <HoverCardTrigger asChild>
                        <div className="max-w-[200px]">
                          <span className="text-sm font-semibold truncate block underline-offset-2 hover:underline">{salutationPrefix}{contact.name}</span>
                          {orgInline && <span className="text-xs text-muted-foreground truncate block">{contact.organization}</span>}
                        </div>
                      </HoverCardTrigger>
                      <HoverCardContent align="start" className="w-80 space-y-3">
                        <div>
                          <p className="font-semibold leading-tight">{contact.name}</p>
                          <p className="text-sm text-muted-foreground">{contact.role || contact.organization || "Keine Rolle hinterlegt"}</p>
                        </div>
                        <div className="space-y-1.5 text-sm">
                          {contact.birthday && <div className="flex items-center gap-2"><CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />{format(new Date(contact.birthday), "dd.MM.yyyy", { locale: de })}</div>}
                          {contact.last_contact && <div className="flex items-center gap-2"><Clock className="h-3.5 w-3.5 text-muted-foreground" />Letzter Kontakt: {format(new Date(contact.last_contact), "dd.MM.yyyy", { locale: de })}</div>}
                          {contact.notes && <p className="text-muted-foreground line-clamp-2">{contact.notes}</p>}
                        </div>
                        <TopicDisplay topicIds={contact.topic_ids ?? []} maxDisplay={4} />
                      </HoverCardContent>
                    </HoverCard>
                  </TableCell>
                )}

                {/* Organisation (eigene Spalte, nur wenn Toggle aktiv) */}
                {orgColumn && (
                  <TableCell className="py-1">
                    <span className="text-sm truncate block max-w-[160px]">
                      {contact.contact_type === "organization" ? "–" : (contact.organization || "–")}
                    </span>
                  </TableCell>
                )}

                {/* Contact info */}
                <TableCell className="py-1">
                  <div className="flex items-center gap-2">
                    {contact.email && (
                      <TooltipProvider><Tooltip><TooltipTrigger asChild>
                        <button
                          className="text-muted-foreground hover:text-foreground"
                          onClick={(e) => void copyContactValue(e, contact.id, "email", contact.email!)}
                          aria-label="E-Mail-Adresse kopieren"
                          title="E-Mail-Adresse kopieren"
                        >
                          <Mail className="h-3.5 w-3.5" />
                        </button>
                      </TooltipTrigger><TooltipContent>{contact.email}</TooltipContent></Tooltip></TooltipProvider>
                    )}
                    {contact.phone && (
                      <TooltipProvider><Tooltip><TooltipTrigger asChild>
                        <button
                          className="text-muted-foreground hover:text-foreground"
                          onClick={(e) => void copyContactValue(e, contact.id, "phone", contact.phone!)}
                          aria-label="Telefonnummer kopieren"
                          title="Telefonnummer kopieren"
                        >
                          <Phone className="h-3.5 w-3.5" />
                        </button>
                      </TooltipTrigger><TooltipContent>{contact.phone}</TooltipContent></Tooltip></TooltipProvider>
                    )}
                    {contact.linkedin && (
                      <TooltipProvider><Tooltip><TooltipTrigger asChild>
                        <button
                          className="text-muted-foreground hover:text-foreground"
                          onClick={(e) => void copyContactValue(e, contact.id, "linkedin", contact.linkedin!)}
                          aria-label="LinkedIn-Profil kopieren"
                          title="LinkedIn-Profil kopieren"
                        >
                          <User className="h-3.5 w-3.5" />
                        </button>
                      </TooltipTrigger><TooltipContent>{contact.linkedin}</TooltipContent></Tooltip></TooltipProvider>
                    )}
                    <InlineActionFeedback message={copiedField?.startsWith(`${contact.id}:`) ? copyFeedback : null} />
                  </div>
                </TableCell>

                {/* Address */}
                <TableCell className="py-1">
                  <span className="text-sm text-muted-foreground truncate block max-w-[180px]">
                    {contact.address || contact.business_city || "—"}
                  </span>
                </TableCell>

                {/* Empty cell for the toggle column */}
                <TableCell className="py-1"></TableCell>
              </TableRow>
            );
          })}
          {virtual && bottomSpace > 0 && <tr aria-hidden="true"><td colSpan={colSpan} style={{ height: bottomSpace, padding: 0 }} /></tr>}
        </TableBody>
      </Table>
      {footer}
    </div>
  );
}
