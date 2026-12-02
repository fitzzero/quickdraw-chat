import * as React from "react";
import { NotFound } from "../components/feedback";

/** A URL no route serves: the app's own not-found panel, inside its shell. */
export default function NotFoundPage(): React.ReactElement {
  return <NotFound />;
}
