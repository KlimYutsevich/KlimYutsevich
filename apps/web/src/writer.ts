import { createContext, useContext, useState } from "react";
import { saveChange, type Action, type Book } from "./demo";
type Writer = (action: Action) => Promise<Book>;
export const SaveContext = createContext<Writer>(saveChange);

// Freeze the revision at dialog open. A refresh must not silently rebase a stale edit.
export function useWriter() {
  const write = useContext(SaveContext);
  const [basis] = useState(() => write);
  return basis;
}
