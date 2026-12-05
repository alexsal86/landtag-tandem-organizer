import { forwardRef } from "react";
import { Check, Circle, MessageCircle, Star, X } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { getColorClasses, type ResponseOption } from "@/lib/decisionTemplates";
import { DECISION_RECOMMENDATION_BUTTON_CLASS, getDecisionButtonStyle } from "./recommendationStyle";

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
  option: Pick<ResponseOption, "key" | "label" | "color" | "icon" | "outcome" | "recommended">;
};

export const DecisionOptionButton = forwardRef<HTMLButtonElement, Props>(
  ({ option, className, children, style, ...props }, ref) => {
    const color = getColorClasses(option.color);
    const approvalStyle = getDecisionButtonStyle(option);
    return (
      <Button ref={ref} type="button" variant="outline" size="sm"
        style={style ?? approvalStyle}
        className={className ?? (approvalStyle
          ? DECISION_RECOMMENDATION_BUTTON_CLASS
          : `${color.textClass} ${color.borderClass} hover:${color.bgClass}`)} {...props}>
        {decisionOptionIcon(option.icon)}
        <span className="ml-1">{option.label}</span>
        {children}
      </Button>
    );
  },
);
DecisionOptionButton.displayName = "DecisionOptionButton";
