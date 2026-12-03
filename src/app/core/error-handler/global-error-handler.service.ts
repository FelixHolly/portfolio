import { ErrorHandler, Injectable, inject } from "@angular/core";
import { NotificationService } from "../notification/notification.service";

interface ErrorNotice {
  title: string;
  message: string;
}

/** Checked in order; chunk load errors also match the network pattern, so they come first. */
const KNOWN_ERRORS: readonly (ErrorNotice & { matches: RegExp })[] = [
  {
    matches: /loading chunk|dynamically imported module|importing a module script failed/i,
    title: "Loading Error",
    message: "Failed to load application resources. Please refresh the page.",
  },
  {
    matches: /webgl|three|gltf|texture|shader/i,
    title: "3D Graphics Error",
    message: "Failed to load 3D content. Please refresh the page.",
  },
  {
    matches: /network|fetch|http|timeout/i,
    title: "Network Error",
    message: "Connection issue detected. Please check your internet connection.",
  },
];

const UNEXPECTED_ERROR: ErrorNotice = {
  title: "Unexpected Error",
  message: "Something went wrong. Please try again or refresh the page.",
};

/** Logs unhandled errors and shows a toast with a user-facing message for the error category. */
@Injectable()
export class GlobalErrorHandler implements ErrorHandler {
  private readonly notifications = inject(NotificationService);

  handleError(error: unknown): void {
    console.error("Global error caught:", error);

    const text = errorText(error);
    const { title, message } =
      KNOWN_ERRORS.find((known) => known.matches.test(text)) ?? UNEXPECTED_ERROR;
    this.notifications.showError(title, message);
  }
}

/** Name and message of a thrown value, which may be an Error, a string or any other value. */
function errorText(error: unknown): string {
  if (typeof error === "string") return error;
  if (typeof error !== "object" || error === null) return "";
  const name = "name" in error ? error.name : undefined;
  const message = "message" in error ? error.message : undefined;
  return [name, message].filter((part) => typeof part === "string").join(" ");
}
