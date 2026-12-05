import { forwardRef } from "react";
import { Check, Circle, MessageCircle, Star, X } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { getColorClasses, type ResponseOption } from "@/lib/decisionTemplates";

export const decisionOptionIcon = (iconName?: string) => {
  switch (iconName) {
    case "check":
      return <Check className="h-3 w-3" />;
    case "x":
      return <X className="h-3 w-3" />;
    case "message-circle":
      return <MessageCircle className="h-3 w-3" />;
    case "star":
      return <Star className="h-3 w-3" />;
    default:
      return <Circle className="h-3 w-3" />;
  }
};

type Props = Omit<ButtonProps, "variant" | "size" | "asChild"> & {
  option: Pick<ResponseOption, "label" | "color" | "icon">;
};

export const DecisionOptionButton = forwardRef<HTMLButtonElement, Props>(
  ({ option, className, children, ...props }, ref) => {
    const color = getColorClasses(option.color);
    return (
      <Button ref={ref} type="button" variant="outline" size="sm"
        className={className ?? `${color.textClass} ${color.borderClass} hover:${color.bgClass}`} {...props}>
        {decisionOptionIcon(option.icon)}
        <span className="ml-1">{option.label}</span>
        {children}
      </Button>
    );
  },
);
DecisionOptionButton.displayName = "DecisionOptionButton";
