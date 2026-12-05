import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { ArrowLeft, Trash2, Mail, Phone, MapPin, Building, Star, Archive, RotateCcw } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { ActivityTimeline, type Activity } from "@/components/contacts/ActivityTimeline";
import { ContactBriefingMemoryTab } from "@/components/contacts/ContactBriefingMemoryTab";
import { ContactFactsSection } from "@/features/facts/components/ContactFactsSection";
import { debugConsole } from "@/utils/debugConsole";
import { toContactCategory, toContactPriority, type Contact, type ContactCategory, type ContactPriority } from "@/types/contact";
import { notify } from "@/lib/notify";

export default function ContactDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [contact, setContact] = useState<Contact | null>(null);
  const [loading, setLoading] = useState(true);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [activitiesLoading, setActivitiesLoading] = useState(false);
  const [isArchiveDialogOpen, setIsArchiveDialogOpen] = useState(false);
  const [archiveReason, setArchiveReason] = useState("");
  const [archiveBusy, setArchiveBusy] = useState(false);

  useEffect(() => {
    if (id && user) {
      fetchContact();
      fetchActivities();
    }
  }, [id, user]);

  const fetchContact = async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('contacts')
        .select('id, name, role:position, organization, email, phone, address, category, priority, last_contact, avatar_url, notes, archived_at, archive_reason')
        .eq('id', id!)
        .single();

      if (error) throw error;
      if (data) {
        setContact({
          contact_type: 'person' as const,
          id: data.id,
          name: data.name,
          role: data.role,
          organization: data.organization,
          email: data.email,
          phone: data.phone,
          address: data.address ?? undefined,
          category: toContactCategory(data.category, null),
          priority: toContactPriority(data.priority, null),
          last_contact: data.last_contact,
          avatar_url: data.avatar_url,
          notes: data.notes,
          archived_at: data.archived_at,
          archive_reason: data.archive_reason,
        });
      }
    } catch (error) {
      debugConsole.error('Error fetching contact:', error);
      notify.error("Fehler", {
        description: "Kontakt konnte nicht geladen werden."
});
    } finally {
      setLoading(false);
    }
  };

  const fetchActivities = async () => {
    if (!id || !user) return;

    try {
      setActivitiesLoading(true);
      const { data, error } = await supabase
        .from("contact_activities")
        .select(`
          id,
          activity_type,
          title,
          description,
          created_at,
          created_by,
          metadata
        `)
        .eq("contact_id", id)
        .order("created_at", { ascending: false });

      if (error) throw error;
      
      const formattedActivities: Activity[] = (data || []).map(activity => ({
        ...activity,
        metadata: (activity.metadata as Record<string, unknown> | null) ?? undefined
      }));
      
      setActivities(formattedActivities);
    } catch (error) {
      debugConsole.error("Error fetching activities:", error);
      notify.error("Fehler", {
        description: "Aktivitäten konnten nicht geladen werden."
});
    } finally {
      setActivitiesLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-subtle p-6 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Kontakt wird geladen...</p>
        </div>
      </div>
    );
  }

  if (!contact) {
    return (
      <div className="min-h-screen bg-gradient-subtle p-6">
        <div className="max-w-4xl mx-auto">
          <Button 
            variant="outline" 
            onClick={() => navigate(-1)}
            className="mb-6"
          >
            <ArrowLeft className="h-4 w-4 mr-2" />
            Zurück
          </Button>
          <Card className="bg-card shadow-card border-border">
            <CardContent className="flex flex-col items-center justify-center py-12">
              <h3 className="text-lg font-semibold mb-2">Kontakt nicht gefunden</h3>
              <p className="text-muted-foreground">Der angeforderte Kontakt existiert nicht.</p>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  const getCategoryColor = (category: ContactCategory | null | undefined): string => {
    switch (category) {
      case "citizen":
        return "bg-palette-blue/20 text-palette-blue";
      case "colleague":
        return "bg-palette-green/20 text-palette-green";
      case "business":
        return "bg-palette-purple/20 text-palette-purple";
      case "media":
        return "bg-palette-orange/20 text-palette-orange";
      case "lobbyist":
        return "bg-muted text-foreground";
      default:
        return "bg-muted text-muted-foreground";
    }
  };

  const getPriorityColor = (priority: ContactPriority | null | undefined): string | undefined => {
    switch (priority) {
      case "high":
        return "border-l-4 border-l-destructive";
      case "medium":
        return "border-l-4 border-l-government-gold";
      case "low":
        return "border-l-4 border-l-muted-foreground";
    }
  };

  const getPriorityLabel = (priority: ContactPriority | null | undefined): string | undefined => {
    switch (priority) {
      case "high": return "Hoch";
      case "medium": return "Mittel";
      case "low": return "Niedrig";
    }
  };

  const getCategoryLabel = (category: ContactCategory | null | undefined): string | undefined => {
    switch (category) {
      case "citizen": return "Bürger";
      case "colleague": return "Kollege";
      case "business": return "Wirtschaft";
      case "media": return "Medien";
      case "lobbyist": return "Lobbyist";
    }
  };

  const getInitials = (name: string): string => {
    return name.split(" ").map(n => n[0]).join("").toUpperCase();
  };

  const handleDelete = async (): Promise<void> => {
    try {
      const { error } = await supabase
        .from('contacts')
        .delete()
        .eq('id', contact.id);

      if (error) throw error;

      notify.success("Kontakt gelöscht", {
        description: `${contact.name} wurde erfolgreich gelöscht.`
});
      navigate("/");
    } catch (error) {
      debugConsole.error('Error deleting contact:', error);
      notify.error("Fehler", {
        description: "Kontakt konnte nicht gelöscht werden."
});
    }
  };

  const handleEdit = (): void => {
    navigate(`/contacts/${id}/edit`);
  };

  const handleArchive = async (): Promise<void> => {
    if (!contact) return;
    setArchiveBusy(true);
    try {
      const { error } = await supabase.rpc("archive_contact", {
        p_contact_id: contact.id,
        p_reason: archiveReason.trim() || undefined,
      });
      if (error) throw error;
      notify.success("Kontakt archiviert", {
        description: `${contact.name} ist nur noch im Archiv sichtbar und bleibt vollständig erhalten.`,
      });
      setIsArchiveDialogOpen(false);
      setArchiveReason("");
      await fetchContact();
    } catch (error) {
      debugConsole.error('Error archiving contact:', error);
      notify.error("Fehler", {
        description: "Kontakt konnte nicht archiviert werden."
      });
    } finally {
      setArchiveBusy(false);
    }
  };

  const handleRestore = async (): Promise<void> => {
    if (!contact) return;
    setArchiveBusy(true);
    try {
      const { error } = await supabase.rpc("unarchive_contact", { p_contact_id: contact.id });
      if (error) throw error;
      notify.success("Kontakt wiederhergestellt", {
        description: `${contact.name} ist wieder in der Kontaktliste sichtbar.`,
      });
      await fetchContact();
    } catch (error) {
      debugConsole.error('Error restoring contact:', error);
      notify.error("Fehler", {
        description: "Kontakt konnte nicht wiederhergestellt werden."
      });
    } finally {
      setArchiveBusy(false);
    }
  };

  const detailLineParts = [contact.role, contact.organization].filter(
    (value): value is string => Boolean(value && value.trim()),
  );
  const detailLine = detailLineParts.length > 0 ? detailLineParts.join(" • ") : "Keine Rolle • Keine Organisation";

  return (
    <main id="main-content" className="min-h-screen bg-gradient-subtle p-6 md:p-8" tabIndex={-1}>
      <div className="max-w-6xl mx-auto">
        {contact.archived_at && (
          <div role="status" className="mb-4 rounded-lg border border-border bg-muted/40 p-4 text-sm">
            <span className="font-medium">Archiviert am {new Date(contact.archived_at).toLocaleDateString("de-DE")}.</span>{" "}
            Der Kontakt ist aus Listen und Auswahlfeldern ausgeblendet, alle Verknüpfungen und die Historie bleiben erhalten.
            {contact.archive_reason ? ` Grund: ${contact.archive_reason}` : ""}
          </div>
        )}
        {/* Header with Back Button */}
        <div className="flex items-center justify-between mb-10">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => navigate(-1)}
            aria-label="Zurück"
            className="h-11 w-11"
          >
            <ArrowLeft className="h-7 w-7" />
          </Button>
          
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon" aria-label="Favorisieren" className="h-11 w-11">
              <Star className="h-6 w-6" />
            </Button>
            {contact.archived_at ? (
              <Button variant="outline" onClick={handleRestore} disabled={archiveBusy} className="h-11 gap-2">
                <RotateCcw className="h-4 w-4" />
                Wiederherstellen
              </Button>
            ) : (
              <Button variant="outline" onClick={() => setIsArchiveDialogOpen(true)} className="h-11 gap-2">
                <Archive className="h-4 w-4" />
                Archivieren
              </Button>
            )}
            <Button onClick={handleEdit} disabled={Boolean(contact.archived_at)} className="h-11 rounded-full px-8 text-lg">
              Bearbeiten
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={handleDelete}
              aria-label="Löschen"
              className="h-11 w-11 text-muted-foreground hover:text-destructive"
            >
              <Trash2 className="h-6 w-6" />
            </Button>
          </div>
        </div>

        {/* Tabs for Contact Details and Activities */}
        <Tabs defaultValue="details" className="space-y-4">
          <TabsList>
            <TabsTrigger value="details">Details</TabsTrigger>
            <TabsTrigger value="facts">Fakten</TabsTrigger>
            <TabsTrigger value="briefing-memory">Briefing-Gedächtnis</TabsTrigger>
            <TabsTrigger value="activities">Aktivitäten</TabsTrigger>
          </TabsList>
          <TabsContent value="facts">
            {id && <ContactFactsSection contactId={id} />}
          </TabsContent>
          <TabsContent value="details">
            <Card className={`bg-card shadow-elegant border-border ${getPriorityColor(contact.priority)}`}>
              <CardHeader className="pb-8">
                <div className="flex flex-col md:flex-row md:items-center gap-6 md:gap-8">
                  <div className="shrink-0">
                    <Avatar className="h-32 w-32 md:h-40 md:w-40">
                      <AvatarImage src={contact.avatar_url ?? undefined} />
                      <AvatarFallback className="bg-primary text-primary-foreground text-4xl">
                        {getInitials(contact.name)}
                      </AvatarFallback>
                    </Avatar>
                  </div>
                  <div className="space-y-3">
                    <CardTitle className="text-3xl md:text-5xl leading-tight">{contact.name}</CardTitle>
                    <p className="text-xl md:text-3xl text-muted-foreground">{detailLine}</p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Badge className={getCategoryColor(contact.category)}>
                        {getCategoryLabel(contact.category)}
                      </Badge>
                      <Badge variant="outline">
                        Priorität: {getPriorityLabel(contact.priority)}
                      </Badge>
                      {contact.archived_at && (
                        <Badge variant="secondary">Archiviert</Badge>
                      )}
                    </div>
                  </div>
                </div>
              </CardHeader>
              
              <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Contact Information */}
                  <div className="space-y-4">
                    <h3 className="text-lg font-semibold mb-3">Kontaktinformationen</h3>
                    
                    <div className="flex items-center gap-3 p-3 bg-muted/30 rounded-lg">
                      <Building className="h-5 w-5 text-muted-foreground" />
                        <div>
                          <p className="font-medium">Organisation</p>
                          <p className="text-muted-foreground">{contact.organization || "Keine Organisation"}</p>
                        </div>
                    </div>
                    
                    <div className="flex items-center gap-3 p-3 bg-muted/30 rounded-lg">
                      <Mail className="h-5 w-5 text-muted-foreground" />
                        <div>
                          <p className="font-medium">E-Mail</p>
                          <p className="text-muted-foreground">{contact.email || "Keine E-Mail"}</p>
                        </div>
                    </div>
                    
                    <div className="flex items-center gap-3 p-3 bg-muted/30 rounded-lg">
                      <Phone className="h-5 w-5 text-muted-foreground" />
                        <div>
                          <p className="font-medium">Telefon</p>
                          <p className="text-muted-foreground">{contact.phone || "Keine Telefonnummer"}</p>
                        </div>
                    </div>
                    
                    {(contact.address || contact.business_city) && (
                      <div className="flex items-center gap-3 p-3 bg-muted/30 rounded-lg">
                        <MapPin className="h-5 w-5 text-muted-foreground" />
                        <div>
                          <p className="font-medium">Standort</p>
                          <p className="text-muted-foreground">{contact.address || contact.business_city}</p>
                        </div>
                      </div>
                    )}
                  </div>
                  
                  {/* Additional Information */}
                  <div className="space-y-4">
                    <h3 className="text-lg font-semibold mb-3">Weitere Informationen</h3>
                    
                    {contact.last_contact && (
                      <div className="p-3 bg-muted/30 rounded-lg">
                        <p className="font-medium mb-1">Letzter Kontakt</p>
                        <p className="text-muted-foreground">{contact.last_contact}</p>
                      </div>
                    )}
                    
                    <div className="p-3 bg-muted/30 rounded-lg">
                      <p className="font-medium mb-1">Kategorie</p>
                      <p className="text-muted-foreground">{getCategoryLabel(contact.category)}</p>
                    </div>
                    
                    <div className="p-3 bg-muted/30 rounded-lg">
                      <p className="font-medium mb-1">Priorität</p>
                      <p className="text-muted-foreground">{getPriorityLabel(contact.priority)}</p>
                    </div>
                  </div>
                </div>
                
                {/* Action Buttons */}
                <div className="flex gap-4 mt-8 pt-6 border-t border-border">
                  <Button className="flex-1" asChild={Boolean(contact.email)} disabled={!contact.email}>
                    {contact.email ? (
                      <a href={`mailto:${contact.email}`}>
                        <Mail className="h-4 w-4 mr-2" />
                        E-Mail senden
                      </a>
                    ) : (
                      <span>
                        <Mail className="h-4 w-4 mr-2" />
                        E-Mail senden
                      </span>
                    )}
                  </Button>
                  <Button variant="outline" className="flex-1" asChild={Boolean(contact.phone)} disabled={!contact.phone}>
                    {contact.phone ? (
                      <a href={`tel:${contact.phone}`}>
                        <Phone className="h-4 w-4 mr-2" />
                        Anrufen
                      </a>
                    ) : (
                      <span>
                        <Phone className="h-4 w-4 mr-2" />
                        Anrufen
                      </span>
                    )}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="briefing-memory">
            {id && <ContactBriefingMemoryTab contactId={id} />}
          </TabsContent>

          <TabsContent value="activities">
            <Card className="bg-card shadow-elegant border-border">
              <CardHeader>
                <CardTitle>Aktivitätsverlauf</CardTitle>
              </CardHeader>
              <CardContent>
                <ActivityTimeline 
                  activities={activities} 
                  loading={activitiesLoading}
                />
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      <Dialog open={isArchiveDialogOpen} onOpenChange={setIsArchiveDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Kontakt archivieren?</DialogTitle>
            <DialogDescription>
              {contact.name} verschwindet aus Kontaktliste und Auswahlfeldern und wird über Verteiler
              nicht mehr angeschrieben. Die Mitgliedschaften bleiben für eine Wiederherstellung
              bestehen, ebenso alle Aktivitäten, Dokumente und Verknüpfungen. Zum endgültigen Löschen
              nutzen Sie den DSGVO-Löschantrag.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="archive-reason">Grund (optional)</Label>
            <Textarea
              id="archive-reason"
              value={archiveReason}
              onChange={(event) => setArchiveReason(event.target.value)}
              placeholder="z. B. Zuständigkeit gewechselt, kein Kontakt mehr"
              rows={3}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsArchiveDialogOpen(false)} disabled={archiveBusy}>
              Abbrechen
            </Button>
            <Button onClick={handleArchive} disabled={archiveBusy}>
              Archivieren
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}
