import { useState, useEffect } from "react";
import { debugConsole } from '@/utils/debugConsole';
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/hooks/useTenant";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { UserBadge } from "@/components/ui/user-badge";
import { AVAILABLE_COLORS } from "@/utils/userColors";
import { Loader2, RefreshCw, Wand2 } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { notify } from "@/lib/notify";
import { InlineActionFeedback, useInlineActionFeedback } from "@/components/ui/inline-action-feedback";

interface UserProfile {
  user_id: string;
  display_name: string | null;
  badge_color: string | null;
}

export const UserColorManager = () => {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState<string | null>(null);
  const { currentTenant } = useTenant();
  const [colorFeedbackKey, setColorFeedbackKey] = useState<string | null>(null);
  const { message: colorFeedback, show: showColorFeedback } = useInlineActionFeedback();

  const loadUsers = async () => {
    if (!currentTenant?.id) {
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      // First get user IDs that belong to this tenant
      const { data: memberships, error: membershipError } = await supabase
        .from('user_tenant_memberships')
        .select('user_id')
        .eq('tenant_id', currentTenant.id)
        .eq('is_active', true);

      if (membershipError) throw membershipError;

      if (!memberships || memberships.length === 0) {
        setUsers([]);
        setLoading(false);
        return;
      }

      const userIds = memberships.map((m: Record<string, any>) => m.user_id);

      // Then get profiles for those users
      const { data, error } = await supabase
        .from('profiles')
        .select('user_id, display_name, badge_color')
        .in('user_id', userIds)
        .order('display_name');

      if (error) throw error;
      setUsers(data || []);
    } catch (error) {
      debugConsole.error('Error loading users:', error);
      notify.error("Fehler beim Laden", {
        description: "Benutzer konnten nicht geladen werden."
});
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, [currentTenant?.id]);

  const updateUserColor = async (userId: string, color: string | null) => {
    setUpdating(userId);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ badge_color: color })
        .eq('user_id', userId);

      if (error) throw error;

      setUsers(prev => prev.map(u => 
        u.user_id === userId ? { ...u, badge_color: color } : u
      ));

      setColorFeedbackKey(`user-${userId}`);
      showColorFeedback("Farbe gespeichert");
    } catch (error) {
      debugConsole.error('Error updating user color:', error);
      notify.error("Fehler", {
        description: "Farbe konnte nicht aktualisiert werden."
});
    } finally {
      setUpdating(null);
    }
  };

  const autoAssignColors = async () => {
    setLoading(true);
    try {
      const updates = users.map((user, index) => ({
        user_id: user.user_id,
        badge_color: AVAILABLE_COLORS[index % AVAILABLE_COLORS.length].value,
      }));

      if (!currentTenant?.id) throw new Error("Kein Büro ausgewählt");
      const { error } = await supabase.rpc("set_admin_user_colors", { _tenant_id: currentTenant.id, _updates: updates });
      if (error) throw error;

      await loadUsers();
      
      setColorFeedbackKey("bulk");
      showColorFeedback(`${users.length} Farben zugewiesen`);
    } catch (error) {
      debugConsole.error('Error auto-assigning colors:', error);
      notify.error("Fehler", {
        description: "Automatische Farbzuweisung fehlgeschlagen."
});
    } finally {
      setLoading(false);
    }
  };

  const resetColors = async () => {
    setLoading(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ badge_color: null })
        .in('user_id', users.map(u => u.user_id));

      if (error) throw error;

      await loadUsers();
      
      setColorFeedbackKey("bulk");
      showColorFeedback("Farben zurückgesetzt");
    } catch (error) {
      debugConsole.error('Error resetting colors:', error);
      notify.error("Fehler", {
        description: "Farben konnten nicht zurückgesetzt werden."
});
    } finally {
      setLoading(false);
    }
  };

  if (loading && users.length === 0) {
    return (
      <div className="flex items-center justify-center p-8">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Benutzerfarben verwalten</CardTitle>
        <CardDescription>
          Weisen Sie jedem Benutzer eine Farbe zu, die in Badges und anderen UI-Elementen verwendet wird.
          Ohne zugewiesene Farbe wird automatisch eine konsistente Farbe basierend auf der Benutzer-ID generiert.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex gap-2 mb-6">
          <Button 
            onClick={autoAssignColors} 
            disabled={loading}
            variant="outline"
          >
            <Wand2 className="h-4 w-4 mr-2" />
            Farben automatisch verteilen
          </Button>
          <Button 
            onClick={resetColors} 
            disabled={loading}
            variant="outline"
          >
            <RefreshCw className="h-4 w-4 mr-2" />
            Alle Farben zurücksetzen
          </Button>
          <InlineActionFeedback message={colorFeedbackKey === "bulk" ? colorFeedback : null} />
        </div>

        <div className="space-y-3">
          {users.map((user) => (
            <div 
              key={user.user_id} 
              className="flex items-center justify-between p-4 border rounded-lg"
            >
              <div className="flex items-center gap-3 flex-1">
                <UserBadge 
                  userId={user.user_id}
                  displayName={user.display_name}
                  badgeColor={user.badge_color}
                />
                <span className="text-sm text-muted-foreground">
                  {user.display_name || 'Unbekannt'}
                </span>
              </div>
              
              <div className="flex items-center gap-2">
                <Select
                  value={user.badge_color || 'none'}
                  onValueChange={(value) => 
                    updateUserColor(user.user_id, value === 'none' ? null : value)
                  }
                  disabled={updating === user.user_id}
                >
                  <SelectTrigger className="w-[180px]">
                    <SelectValue placeholder="Farbe wählen" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Automatisch (Hash)</SelectItem>
                    {AVAILABLE_COLORS.map((color) => (
                      <SelectItem key={color.value} value={color.value}>
                        <div className="flex items-center gap-2">
                          <div 
                            className="w-4 h-4 rounded"
                            style={{ backgroundColor: color.hex }}
                          />
                          {color.label}
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                
                {updating === user.user_id && (
                  <Loader2 className="h-4 w-4 animate-spin" />
                )}
                <InlineActionFeedback message={colorFeedbackKey === `user-${user.user_id}` ? colorFeedback : null} />
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
};
