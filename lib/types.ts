export type EngineId = "builtin" | "microlink" | "mshots";

export type AuthorKind = "owner" | "team" | "client";
export type Visibility = "everyone" | "team";

/** How much a piece of feedback matters. Older comments read as "fix". */
export type Severity = "blocker" | "fix" | "nit";

/** Derived unless a manager has pinned an override. "waiting" is override-only. */
export type CanvasStatus =
  | "draft"
  | "in_review"
  | "waiting"
  | "changes"
  | "approved"
  | "archived";
export type RenderMode = "snapshot" | "live";

export type OrgRole = "owner" | "admin" | "member" | "viewer";
export type CanvasRole = "manager" | "editor" | "commenter" | "viewer";
export type CanvasVisibility = "link" | "workspace" | "invite";

/** Anchors are stored in normalised page coordinates (0..1) so a comment keeps
 *  its place at any viewport width. Live pages also keep a DOM selector. */
export type Anchor =
  | { kind: "point"; x: number; y: number; selector?: string }
  | { kind: "region"; x: number; y: number; w: number; h: number }
  | { kind: "ellipse"; x: number; y: number; w: number; h: number }
  | { kind: "line"; x: number; y: number; x2: number; y2: number }
  | { kind: "arrow"; x: number; y: number; x2: number; y2: number }
  | { kind: "path"; x: number; y: number; points: [number, number][] };

export type Attachment = {
  id: string;
  kind: "image" | "link";
  url: string;
  name?: string;
};

export type ReplyRow = {
  id: string;
  comment_id: string;
  author_name: string;
  author_key: string;
  author_user_id?: string | null;
  author_guest_id?: string | null;
  body: string;
  created_at: string;
};

export type CommentRow = {
  id: string;
  canvas_id: string;
  page_id: string;
  anchor: Anchor;
  author_name: string;
  author_key: string;
  author_kind: AuthorKind;
  author_user_id?: string | null;
  author_guest_id?: string | null;
  assignee_user_id?: string | null;
  assignee_name?: string | null;
  mentions?: string[];
  /** Comment ids this note points at with #n. */
  refs?: string[];
  /** Filled in on read: ids of comments pointing at this one. */
  referenced_by?: string[];
  /** Filled in on read: who opened this thread, newest first (max 5). */
  seen_by?: Array<{ name: string; at: string }>;
  severity?: Severity;
  edited_at?: string | null;
  deleted_with_page?: string | null;
  visibility: Visibility;
  body: string;
  attachments: Attachment[] | null;
  resolved_at: string | null;
  /** Set when the team has fixed something and wants the client to verify it. */
  recheck_at: string | null;
  deleted_at: string | null;
  version: number;
  created_at: string;
  updated_at: string;
  replies?: ReplyRow[];
};

/** An earlier capture of the same page, kept for the before/after slider. */
export type PageVersion = {
  image_url: string;
  width: number | null;
  height: number | null;
  captured_at: string;
  capture_engine: string | null;
};

export type PageRow = {
  id: string;
  canvas_id: string;
  url: string | null;
  title: string | null;
  width: number | null;
  height: number | null;
  image_url: string | null;
  mode: RenderMode;
  capture_engine: string | null;
  capture_ms: number | null;
  sort_order: number;
  captured_at: string;
  deleted_at?: string | null;
  history?: PageVersion[];
};

export type CanvasRow = {
  id: string;
  org_id?: string | null;
  created_by?: string | null;
  visibility?: CanvasVisibility;
  name: string;
  client: string | null;
  source_url: string | null;
  share_token: string;
  comments_paused: boolean;
  deadline: string | null;
  status_override?: CanvasStatus | null;
  archived_at?: string | null;
  status?: CanvasStatus;
  version: number;
  created_at: string;
  updated_at: string;
  pages?: PageRow[];
  comments?: CommentRow[];
};

export type ApprovalRow = {
  id: string;
  canvas_id: string;
  decision: "approved" | "changes";
  note: string | null;
  reviewer_name: string;
  reviewer_key: string | null;
  reviewer_user_id?: string | null;
  version: number;
  created_at: string;
};

export type PublicUser = {
  id: string;
  email: string;
  name: string;
  avatar_color: string | null;
};

export type OrgSummary = {
  id: string;
  name: string;
  slug: string;
  role: OrgRole;
  personal: boolean;
};

export type PersonRef = {
  id: string;
  name: string;
  role: CanvasRole | OrgRole;
  kind: "member" | "guest";
};

export type Viewer = {
  kind: AuthorKind;
  canComment: boolean;
  isTeam: boolean;
  role: CanvasRole | null;
  canEdit: boolean;
  canManage: boolean;
  canAssign: boolean;
  user: PublicUser | null;
  guest: { id: string; name: string } | null;
  orgRole: OrgRole | null;
  name: string;
};

export type VisitSummary = {
  name: string;
  kind: "team" | "client";
  first_seen_at: string;
  last_seen_at: string;
};

export type PresenceUser = { name: string; kind: "team" | "client" };

export type EventRow = {
  id: string;
  canvas_id: string;
  org_id: string;
  kind: string;
  actor_user_id: string | null;
  actor_name: string;
  actor_kind: "team" | "client" | "system";
  comment_id: string | null;
  page_id: string | null;
  audience: "all" | "team";
  text: string;
  created_at: string;
};

export type CanvasPayload = {
  canvas: CanvasRow;
  pages: PageRow[];
  comments: CommentRow[];
  approvals: ApprovalRow[];
  viewer: Viewer;
  people: PersonRef[];
  visits?: VisitSummary[];
  presence?: PresenceUser[];
  previousVisit?: string | null;
};

export type CaptureResult = {
  imageUrl: string;
  width: number | null;
  height: number | null;
  title: string | null;
  icon: string | null;
  engine: string;
  ms: number;
};

export type CardSummary = CanvasRow & {
  pages: PageRow[];
  open: number;
  resolved: number;
  approval: "approved" | "changes" | null;
  approval_at: string | null;
  role: CanvasRole | null;
  shared: boolean;
  org_name: string | null;
  /** Latest time a client-side viewer opened the card. */
  client_seen_at?: string | null;
};

export type MembersResponse = {
  members: Array<{ user_id: string; name: string; email: string; role: CanvasRole | OrgRole }>;
  people: PersonRef[];
};

export type InviteSummary = {
  id: string;
  kind: "org" | "canvas";
  role: string;
  org_id: string;
  org_name: string;
  canvas_id: string | null;
  canvas_name: string | null;
  invited_by: string;
  email: string | null;
  expires_at: string;
  max_uses: number | null;
  uses: number;
  created_at: string;
  expired: boolean;
};

export type InboxComment = {
  id: string;
  canvas_id: string;
  canvas_name: string;
  body: string;
  author_name: string;
  assignee_name: string | null;
  recheck_at: string | null;
  created_at: string;
};

export type InboxMention = {
  id: string;
  canvas_id: string;
  canvas_name: string;
  comment_id: string | null;
  actor_name: string;
  text: string;
  created_at: string;
};
