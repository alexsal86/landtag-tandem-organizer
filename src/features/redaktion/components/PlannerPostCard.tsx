import { memo } from "react";
import { Mail } from "lucide-react";
import { Instagram, Facebook, Linkedin, Twitter } from "@/components/icons/SocialIcons";
import { Badge } from "@/components/ui/badge";
import { format } from "date-fns";
import type { SocialPlannerItem } from "@/features/redaktion/hooks/useSocialPlannerItems";
import { plannerStatusColor, plannerStatusLabel } from "@/features/redaktion/status";
import { isPlannerCardActivationKey } from "@/features/redaktion/utils/plannerA11y";

const CHANNEL_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  instagram: Instagram,
  facebook: Facebook,
  linkedin: Linkedin,
  x: Twitter,
  twitter: Twitter,
  newsletter: Mail,
};

export const PLANNER_ITEM_MIME = "application/x-planner-item";

interface Props {
  item: SocialPlannerItem;
  onClick?: () => void;
}

export const PlannerPostCard = memo(function PlannerPostCard({ item, onClick }: Props) {
  const time = item.scheduled_for ? format(new Date(item.scheduled_for), "HH:mm") : null;
  const channelSlugs = (item.channel_slugs || []).filter((slug, index, arr) => arr.indexOf(slug) === index);
  const imageUrl = item.image_url;
  const hiddenChannelCount = Math.max(channelSlugs.length - 1, 0);
  const showCollapsedChannels = channelSlugs.length > 2;

  return (
    <div
      data-social-planner-item-id={item.id}
      className="cursor-grab active:cursor-grabbing rounded-md border bg-card p-2 shadow-sm transition-shadow hover:shadow-md text-xs space-y-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-label={onClick ? `Beitrag „${item.topic}“ bearbeiten` : undefined}
      onClick={onClick}
      onKeyDown={(e) => {
        if (!onClick || !isPlannerCardActivationKey(e.key)) return;
        e.preventDefault();
        onClick();
      }}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(PLANNER_ITEM_MIME, item.id);
        e.dataTransfer.effectAllowed = "move";
      }}
      title="Zum Verschieben auf einen anderen Tag ziehen"
    >
      {/* Header: channel icons + time */}
      <div className="flex items-center justify-between gap-1">
        <div className="group relative">
          <div className="flex items-center gap-1 rounded-md bg-muted px-1.5 py-1">
            {showCollapsedChannels ? (
              <>
                {(() => {
                  const Icon = CHANNEL_ICONS[channelSlugs[0]];
                  return Icon ? <Icon className="h-3.5 w-3.5 text-muted-foreground" /> : null;
                })()}
                <span className="text-[10px] font-medium leading-none text-muted-foreground">{hiddenChannelCount}+</span>
              </>
            ) : (
              channelSlugs.map((slug) => {
                const Icon = CHANNEL_ICONS[slug];
                return Icon ? <Icon key={slug} className="h-3.5 w-3.5 text-muted-foreground" /> : null;
              })
            )}
          </div>
          {showCollapsedChannels && (
            <div className="pointer-events-none absolute left-0 top-0 z-10 flex items-center gap-1 rounded-md bg-muted px-1.5 py-1 opacity-0 shadow-sm transition-opacity group-hover:opacity-100">
              {channelSlugs.map((slug) => {
                const Icon = CHANNEL_ICONS[slug];
                return Icon ? <Icon key={`expanded-${slug}`} className="h-3.5 w-3.5 text-muted-foreground" /> : null;
              })}
            </div>
          )}
        </div>
        {time && <span className="text-[10px] text-muted-foreground">{time}</span>}
      </div>

      {/* Image thumbnail */}
      {imageUrl && (
        <div className="overflow-hidden rounded">
          <img src={imageUrl} alt="" className="h-16 w-full object-cover" />
        </div>
      )}

      {/* Title */}
      <p className="font-semibold leading-tight line-clamp-2">{item.topic}</p>
      {(item.campaign_name || item.content_pillar) && (
        <div className="flex flex-wrap gap-1">
          {item.campaign_name && <Badge variant="outline" className="text-[9px]">{item.campaign_name}</Badge>}
          {item.content_pillar && <Badge variant="secondary" className="text-[9px]">{item.content_pillar}</Badge>}
        </div>
      )}

      {/* Draft text preview */}
      {item.draft_text && (
        <p className="text-muted-foreground line-clamp-2 leading-snug">{item.draft_text}</p>
      )}

      {/* Status and responsible person below the post content. */}
      <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-[10px] leading-snug text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: plannerStatusColor(item.workflow_status) }} aria-hidden="true" />
          {plannerStatusLabel(item.workflow_status)}
        </span>
        <span aria-hidden="true">·</span>
        <span className="min-w-0 break-words">{item.responsible_user_name || (item.responsible_user_id ? "Zugewiesen" : "Nicht zugewiesen")}</span>
      </div>
    </div>
  );
});
