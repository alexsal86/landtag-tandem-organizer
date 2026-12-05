import type { Database } from "@/integrations/supabase/types";
import { useState, useEffect } from "react";
import { debugConsole } from '@/utils/debugConsole';
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/use-toast";
import { useTenant } from "@/hooks/useTenant";
import { Skeleton } from "@/components/ui/skeleton";
import { Edit, Plus, Save, X, GripVertical } from "lucide-react";
import { LucideIcon } from "lucide-react";
import { getLucideIcon } from "@/utils/iconUtils";
import { DragDropContext, Droppable, Draggable, type DropResult } from "@hello-pangea/dnd";
import { TagIconPicker } from "@/components/contacts/TagIconPicker";
import { notify } from "@/lib/notify";
import { ConfigDeleteDialog } from "@/features/admin/ConfigDeleteDialog";
import { parseConfigRename, summarizeConfigRename } from "@/features/admin/configImpact";

type ConfigurableType = {
  id: string;
  name: string;
  label: string | null;
  color?: string | null;
  icon?: string | null;
  is_active: boolean | null;
  order_index: number | null;
};

interface ConfigurableTypeSettingsProps {
  readOnly?: boolean;
  title: string;
  tableName: 'task_categories' | 'todo_categories' | 'case_file_types' | 'document_categories' | 'appointment_categories' | 'appointment_statuses' | 'appointment_locations' | 'task_statuses' | 'case_file_processing_statuses';
  entityName: string;
  deleteWarning?: string;
  hasIcon?: boolean;
  hasColor?: boolean;
  defaultIcon?: string;
  defaultColor?: string;
}


const TENANT_SCOPED_TABLES = [
  'task_categories',
  'case_file_types',
  'document_categories',
  'appointment_categories',
  'appointment_statuses',
  'appointment_locations',
  'case_file_processing_statuses',
  
] as const;

const isTenantScopedTable = (tableName: ConfigurableTypeSettingsProps['tableName']) =>
  TENANT_SCOPED_TABLES.includes(tableName as (typeof TENANT_SCOPED_TABLES)[number]);

export function ConfigurableTypeSettings({
  readOnly = false,
  title,
  tableName,
  entityName,
  deleteWarning,
  hasIcon = true,
  hasColor = true,
  defaultIcon = 'Folder',
  defaultColor = '#3b82f6'
}: ConfigurableTypeSettingsProps) {
  const { currentTenant } = useTenant();
  const [items, setItems] = useState<ConfigurableType[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingItem, setEditingItem] = useState<{ id: string; label: string; color: string; icon?: string } | null>(null);
  const [newItem, setNewItem] = useState<{ label: string; color: string; icon?: string } | null>(null);

  useEffect(() => {
    loadItems();
  }, [currentTenant?.id, tableName]);

  const loadItems = async () => {
    try {
      setLoading(true);
      let query = supabase
        .from(tableName)
        .select('*')
        .order('order_index');

      if (isTenantScopedTable(tableName)) {
        if (!currentTenant?.id) {
          throw new Error('Kein aktiver Mandant ausgewählt.');
        }
        query = query.filter('tenant_id', 'eq', currentTenant.id);
      }

      const { data, error } = await query;

      if (error) throw error;
      setItems(data || []);
    } catch (error) {
      debugConsole.error(`Error loading ${tableName}:`, error);
      notify.error("Fehler", { description: `${title} konnten nicht geladen werden.`
});
    } finally {
      setLoading(false);
    }
  };

  const getIconComponent = (iconName?: string | null): LucideIcon | null => {
    if (!iconName) return null;
    return getLucideIcon(iconName);
  };

  const handleDragEnd = async (result: DropResult) => {
    if (!result.destination) return;

    const reorderedItems = Array.from(items);
    const [movedItem] = reorderedItems.splice(result.source.index, 1);
    reorderedItems.splice(result.destination.index, 0, movedItem);

    const updatedItems = reorderedItems.map((item, index) => ({
      ...item,
      order_index: index
    }));

    setItems(updatedItems);

    try {
      if (!currentTenant?.id) throw new Error('Kein Büro ausgewählt');
      const { error } = await supabase.rpc('reorder_admin_items', {
        _table: tableName, _tenant_id: currentTenant.id, _ids: updatedItems.map(item => item.id),
      });
      if (error) throw error;
      notify.success("Erfolg", { description: "Reihenfolge wurde gespeichert." 
});
    } catch (error) {
      debugConsole.error('Error updating order:', error);
      notify.error("Fehler", { description: "Reihenfolge konnte nicht gespeichert werden."
});
      loadItems();
    }
  };

  const handleCreate = async () => {
    if (!newItem?.label.trim()) return;

    try {
      const insertData: Record<string, unknown> = {
        name: newItem.label.toLowerCase().replace(/\s+/g, '_'),
        label: newItem.label,
        order_index: Math.max(...items.map(i => i.order_index ?? 0), -1) + 1
      };

      if (isTenantScopedTable(tableName)) {
        if (!currentTenant?.id) {
          throw new Error('Kein aktiver Mandant ausgewählt.');
        }
        insertData.tenant_id = currentTenant.id;
      }

      if (hasColor) {
        insertData.color = newItem.color || defaultColor;
      }
      if (hasIcon) {
        insertData.icon = newItem.icon || defaultIcon;
      }

      const { error } = await supabase.from(tableName as "task_categories").insert(insertData as Database["public"]["Tables"]["task_categories"]["Insert"]);
      if (error) throw error;

      await loadItems();
      setNewItem(null);
      notify.success("Erfolg", { description: `${entityName} wurde erfolgreich hinzugefügt.` 
});
    } catch (error: unknown) {
      debugConsole.error(`Error adding ${entityName}:`, error);
      notify.error("Fehler", { description: `${entityName} konnte nicht hinzugefügt werden.`
});
    }
  };

  const handleSave = async () => {
    if (!editingItem?.label.trim()) return;

    const original = items.find(item => item.id === editingItem.id);
    const labelChanged = (original?.label ?? '') !== editingItem.label;

    // Optimistic UI: Update state immediately
    const previousItems = [...items];
    const updatedItems = items.map(item => 
      item.id === editingItem.id 
        ? { ...item, label: editingItem.label, color: editingItem.color, icon: editingItem.icon }
        : item
    );
    setItems(updatedItems);
    setEditingItem(null);

    try {
      // Umbenennen zieht die referenzierten name/label-Werte in den Fachdaten mit.
      // Ein direktes UPDATE der Konfigurationszeile würde die Verweise zurücklassen.
      if (labelChanged) {
        const { data, error } = await supabase.rpc('rename_config_item', {
          _table: tableName,
          _id: editingItem.id,
          _label: editingItem.label,
          _color: hasColor ? editingItem.color : undefined,
          _icon: hasIcon ? editingItem.icon ?? undefined : undefined,
          _set_color: hasColor,
          _set_icon: hasIcon,
        });
        if (error) throw error;

        const renamed = parseConfigRename(data);
        await loadItems();
        notify.success("Erfolg", {
          description: renamed.known
            ? `${entityName} wurde umbenannt. ${summarizeConfigRename(renamed)}`
            : `${entityName} wurde umbenannt.`
        });
        return;
      }

      // `name` ist der technische Schlüssel und wird beim Bearbeiten nicht aus
      // der Bezeichnung neu abgeleitet: sonst ändert schon das Speichern von
      // Farbe oder Icon den Statuswert, den Client und Datenbankfunktionen
      // schreiben. Umbenennen läuft über rename_config_item.
      const updateData: Record<string, unknown> = {
        label: editingItem.label
      };

      if (hasColor) {
        updateData.color = editingItem.color;
      }
      if (hasIcon) {
        updateData.icon = editingItem.icon || null;
      }

      const { error } = await supabase.from(tableName as "task_categories").update(updateData as Database["public"]["Tables"]["task_categories"]["Update"]).eq('id', editingItem.id);
      
      if (error) {
        // Rollback on error
        setItems(previousItems);
        throw error;
      }

      notify.success("Erfolg", { description: `${entityName} wurde erfolgreich aktualisiert.` 
});
    } catch (error: unknown) {
      setItems(previousItems);
      debugConsole.error(`Error updating ${entityName}:`, error);
      const message = error && typeof error === 'object' && 'message' in error
        ? String((error as { message: unknown }).message)
        : `${entityName} konnte nicht aktualisiert werden.`;
      notify.error("Fehler", { description: message });
    }
  };

  // Gelöscht wird ausschließlich über delete_config_item (Dialog mit Folgenabschätzung);
  // ein direktes DELETE auf die Tabelle weist der Guard-Trigger ab.
  const handleDeleted = async () => {
    await loadItems();
    notify.success("Erfolg", { description: `${entityName} wurde erfolgreich gelöscht.` });
  };

  const deactivateItem = async (id: string) => {
    const previousItems = [...items];
    setItems(items.map(item => item.id === id ? { ...item, is_active: false } : item));

    try {
      const { error } = await supabase.from(tableName).update({ is_active: false }).eq('id', id);
      if (error) {
        setItems(previousItems);
        throw error;
      }
      notify.success("Erfolg", { description: `${entityName} wurde deaktiviert.` });
    } catch (error: unknown) {
      debugConsole.error(`Error deactivating ${entityName}:`, error);
      notify.error("Fehler", { description: `${entityName} konnte nicht deaktiviert werden.` });
    }
  };

  const toggleActive = async (id: string, isActive: boolean) => {
    // Optimistic UI: Update state immediately
    const previousItems = [...items];
    const updatedItems = items.map(item => 
      item.id === id ? { ...item, is_active: !isActive } : item
    );
    setItems(updatedItems);

    try {
      const { error } = await supabase.from(tableName).update({ is_active: !isActive }).eq('id', id);
      
      if (error) {
        // Rollback on error
        setItems(previousItems);
        throw error;
      }

      notify.success("Erfolg", { description: `${entityName} wurde ${!isActive ? 'aktiviert' : 'deaktiviert'}.` 
});
    } catch (error: unknown) {
      debugConsole.error(`Error toggling ${entityName}:`, error);
      notify.error("Fehler", { description: "Status konnte nicht geändert werden."
});
    }
  };

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          {title}
          <Button
            disabled={readOnly}
            onClick={() => setNewItem({ label: '', color: defaultColor, icon: defaultIcon })}
            size="sm"
            className="ml-2"
          >
            <Plus className="h-4 w-4 mr-1" />
            {entityName} hinzufügen
          </Button>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {readOnly && <p className="mb-3 text-sm text-muted-foreground">Plattformweite Stammdaten. Änderungen erfordern Plattformrechte.</p>}
        <fieldset disabled={readOnly}>
        <DragDropContext onDragEnd={handleDragEnd}>
          <Droppable droppableId={`${tableName}-list`}>
            {(provided) => (
              <div {...provided.droppableProps} ref={provided.innerRef}>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-8"></TableHead>
                      <TableHead>Label</TableHead>
                      {hasIcon && <TableHead className="w-16">Icon</TableHead>}
                      {hasColor && <TableHead className="w-24">Farbe</TableHead>}
                      <TableHead className="w-20">Status</TableHead>
                      <TableHead className="w-32">Aktionen</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {newItem && (
                      <TableRow>
                        <TableCell></TableCell>
                        <TableCell>
                          <Input
                            value={newItem.label}
                            onChange={(e) => setNewItem({ ...newItem, label: e.target.value })}
                            placeholder={`${entityName}-Name eingeben...`}
                            className="h-8"
                          />
                        </TableCell>
                        {hasIcon && (
                          <TableCell>
                            <TagIconPicker
                              value={newItem.icon}
                              onChange={(icon) => setNewItem({ ...newItem, icon })}
                            />
                          </TableCell>
                        )}
                        {hasColor && (
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <input
                                type="color"
                                value={newItem.color}
                                onChange={(e) => setNewItem({ ...newItem, color: e.target.value })}
                                className="w-8 h-8 border border-border rounded cursor-pointer"
                              />
                            </div>
                          </TableCell>
                        )}
                        <TableCell>
                          <span className="text-sm text-muted-foreground">Aktiv</span>
                        </TableCell>
                        <TableCell>
                          <div className="flex gap-1">
                            <Button
                              onClick={handleCreate}
                              size="sm"
                              variant="outline"
                              className="h-8 w-8 p-0"
                            >
                              <Save className="h-4 w-4" />
                            </Button>
                            <Button
                              onClick={() => setNewItem(null)}
                              size="sm"
                              variant="outline"
                              className="h-8 w-8 p-0"
                            >
                              <X className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    )}

                    {items.map((item, index) => (
                      <Draggable key={item.id} draggableId={item.id} index={index} isDragDisabled={readOnly}>
                        {(provided) => (
                          <TableRow
                            ref={provided.innerRef}
                            {...provided.draggableProps}
                            className={!item.is_active ? "opacity-50" : ""}
                          >
                            <TableCell {...provided.dragHandleProps} className="cursor-move">
                              <GripVertical className="h-4 w-4 text-muted-foreground" />
                            </TableCell>
                            <TableCell>
                              {editingItem?.id === item.id ? (
                                <Input
                                  value={editingItem.label}
                                  onChange={(e) => setEditingItem({ ...editingItem, label: e.target.value })}
                                  className="h-8"
                                />
                              ) : (
                                <div className="flex items-center gap-2">
                                  {hasColor && (
                                    <span
                                      className="inline-block w-3 h-3 rounded-full"
                                      style={{ backgroundColor: item.color || defaultColor }}
                                    />
                                  )}
                                  {hasIcon && (() => {
                                    const Icon = getIconComponent(item.icon);
                                    return Icon ? <Icon className="h-3.5 w-3.5" /> : null;
                                  })()}
                                  {item.label}
                                </div>
                              )}
                            </TableCell>
                            {hasIcon && (
                              <TableCell>
                                {editingItem?.id === item.id ? (
                                  <TagIconPicker
                                    value={editingItem.icon}
                                    onChange={(icon) => setEditingItem({ ...editingItem, icon })}
                                  />
                                ) : (
                                  (() => {
                                    const Icon = getIconComponent(item.icon);
                                    return Icon ? (
                                      <div className="flex items-center justify-center w-8 h-8">
                                        <Icon className="h-4 w-4" />
                                      </div>
                                    ) : (
                                      <div className="flex items-center justify-center w-8 h-8 text-muted-foreground">
                                        -
                                      </div>
                                    );
                                  })()
                                )}
                              </TableCell>
                            )}
                            {hasColor && (
                              <TableCell>
                                {editingItem?.id === item.id ? (
                                  <input
                                    type="color"
                                    value={editingItem.color}
                                    onChange={(e) => setEditingItem({ ...editingItem, color: e.target.value })}
                                    className="w-8 h-8 border border-border rounded cursor-pointer"
                                  />
                                ) : (
                                  <span
                                    className="inline-block w-8 h-8 rounded border border-border cursor-pointer"
                                    style={{ backgroundColor: item.color || defaultColor }}
                                  />
                                )}
                              </TableCell>
                            )}
                            <TableCell>
                              <Button
                                onClick={() => toggleActive(item.id, item.is_active ?? true)}
                                size="sm"
                                variant={item.is_active ? "default" : "secondary"}
                                className="h-6 px-2 text-xs"
                              >
                                {item.is_active ? 'Aktiv' : 'Inaktiv'}
                              </Button>
                            </TableCell>
                            <TableCell>
                              <div className="flex gap-1">
                                {editingItem?.id === item.id ? (
                                  <>
                                    <Button
                                      onClick={handleSave}
                                      size="sm"
                                      variant="outline"
                                      className="h-8 w-8 p-0"
                                    >
                                      <Save className="h-4 w-4" />
                                    </Button>
                                    <Button
                                      onClick={() => setEditingItem(null)}
                                      size="sm"
                                      variant="outline"
                                      className="h-8 w-8 p-0"
                                    >
                                      <X className="h-4 w-4" />
                                    </Button>
                                  </>
                                ) : (
                                  <>
                                    <Button
                                      onClick={() => setEditingItem({ 
                                        id: item.id, 
                                        label: item.label ?? '', 
                                        color: item.color ?? defaultColor, 
                                        icon: item.icon || undefined 
                                      })}
                                      size="sm"
                                      variant="outline"
                                      className="h-8 w-8 p-0"
                                    >
                                      <Edit className="h-4 w-4" />
                                    </Button>
                                    <ConfigDeleteDialog
                                      tableName={tableName}
                                      item={item}
                                      entityName={entityName}
                                      deleteWarning={deleteWarning}
                                      onDeleted={handleDeleted}
                                      onDeactivate={deactivateItem}
                                    />
                                  </>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        )}
                      </Draggable>
                    ))}
                    {provided.placeholder}
                  </TableBody>
                </Table>
              </div>
            )}
          </Droppable>
        </DragDropContext>
        </fieldset>
      </CardContent>
    </Card>
  );
}