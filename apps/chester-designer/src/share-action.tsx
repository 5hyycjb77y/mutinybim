import { useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Label, MutinyThemeProvider } from "@permitzip/bim-ui";
import { panelScheme } from "./panel-scheme";
import { designShare, FILE_VIEW, type SharedDesign } from "./share-format";
import { saveBlob } from "./store";

type Capture = (notes: boolean) => SharedDesign;

function ShareAction({ capture }: { capture: Capture }) {
  const [notes, setNotes] = useState(false);
  const [result, setResult] = useState<ReturnType<typeof designShare>>();
  const [message, setMessage] = useState("");
  function prepare() {
    setMessage("");
    setResult(undefined);
    try {
      setResult(designShare(location.href, capture(notes)));
    } catch {
      setMessage("Could not prepare a complete snapshot. Check the bookcase inputs and saved Tape readings. Maximum file: 2 MB.");
    }
  }
  return <Card>
    <CardHeader>
      <CardTitle>Share a snapshot</CardTitle>
      <CardDescription>Current room layout, finishes, kitchen, bookcase preview and Tape readings saved on this device. Includes active scheme choices. Custom names stay local. No model file, other options, reports or photos.</CardDescription>
    </CardHeader>
    <CardContent>
      <p>View only, not private. Anyone with the link or file can read the data. Check notes for personal details before including them.</p>
      <Label><Input type="checkbox" checked={notes} onChange={event => {
        setNotes(event.currentTarget.checked); setResult(undefined); setMessage("");
      }} /> Include Tape notes, if any</Label>
      <Button type="button" onClick={prepare}>Prepare snapshot</Button>
      {result?.type === "link" && <>
        <Label htmlFor="snapshot-link">View-only link</Label>
        <Input id="snapshot-link" readOnly value={result.url} onFocus={e => e.currentTarget.select()} />
        <Button type="button" onClick={async () => {
          try { await navigator.clipboard.writeText(result.url); setMessage("Copied."); }
          catch { setMessage("Select the link and copy it manually."); }
        }}>Copy link</Button>
        <a href={result.url} target="_blank" rel="noopener noreferrer">Preview snapshot</a>
      </>}
      {result?.type === "file" && <>
        <p>Too large for a link. Send this JSON instead. In the app choose Share → Open a snapshot file.</p>
        <Button type="button" onClick={() => saveBlob(new Blob([result.json], { type: "application/json" }), "chester-snapshot.json")}>Download snapshot</Button>
      </>}
      <div role="status">{message}</div>
      <a href={FILE_VIEW} target="_blank" rel="noopener noreferrer">Open a snapshot file</a>
    </CardContent>
  </Card>;
}

let root: Root | undefined;
export function renderShare(host: HTMLElement, capture: Capture) {
  if (!root) {
    const mount = document.createElement("div");
    host.replaceChildren(mount);
    root = createRoot(mount);
  }
  root.render(<MutinyThemeProvider className="design-share" colorScheme={panelScheme(host)}><ShareAction capture={capture} /></MutinyThemeProvider>);
}
export function unmountShare() {
  root?.unmount();
  root = undefined;
}
