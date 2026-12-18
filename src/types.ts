export interface ArgumentStep {
  readonly label: string;
  readonly detail: string;
  readonly evidenceQuote: string;
  readonly evidenceHash: string;
}

export interface Episode {
  readonly year: number;
  readonly episodeNo: number;
  readonly title: string;
  readonly duration: string;
  readonly publishDate: string;
  readonly sourceUrls: Readonly<Record<string, string>> & { readonly raw: string };
  readonly coreQuestion: string;
  readonly summary: string;
  readonly thesis: string;
  readonly worldContext: string;
  readonly chinaContext: string;
  readonly argumentSteps: readonly ArgumentStep[];
  readonly people: readonly string[];
  readonly places: readonly string[];
  readonly institutions: readonly string[];
  readonly events: readonly string[];
  readonly themes: readonly string[];
  readonly primaryTopic: string;
  readonly secondaryTopics: readonly string[];
  readonly relatedYears: readonly number[];
  readonly reviewPrompts: readonly string[];
  readonly wikiPath: string;
  readonly sections: Readonly<Record<string, string>>;
}

export type ReaderEpisode = Omit<Episode, "wikiPath" | "sections" | "argumentSteps" | "sourceUrls"> & {
  readonly sourceUrls: Readonly<Record<string, string>>;
  readonly argumentSteps: readonly Pick<ArgumentStep, "label" | "detail">[];
};

export type EpisodeHeading = Pick<ReaderEpisode,
  "year" | "episodeNo" | "title" | "coreQuestion" | "duration" | "themes" | "primaryTopic" | "secondaryTopics"
>;

export type EpisodeDetail = Omit<ReaderEpisode, keyof EpisodeHeading>;
export type Volume = Readonly<Record<number, EpisodeDetail>>;

export interface Theme {
  readonly name: string;
  readonly summary: string;
  readonly linkedYears: readonly number[];
  readonly wikiPath: string;
}

export interface Topic {
  readonly name: string;
  readonly parentTheme: string;
  readonly summary: string;
  readonly linkedYears: readonly number[];
  readonly primaryYears: readonly number[];
  readonly secondaryYears: readonly number[];
  readonly wikiPath: string;
}

export interface Entity {
  readonly name: string;
  readonly type: string;
  readonly years: readonly number[];
  readonly aliases?: readonly string[];
  readonly summary?: string;
  readonly lens?: string;
  readonly includes?: readonly string[];
  readonly relatedConcepts?: readonly string[];
  readonly wikiPath?: string;
}

export interface WikiLogEntry {
  readonly date: string;
  readonly action: string;
  readonly title: string;
}

export type GraphNodeType = "episode" | "theme" | "person" | "place" | "institution" | "event";

export type GraphEdgeType =
  | "has_theme"
  | "mentions_person"
  | "mentions_place"
  | "mentions_institution"
  | "mentions_event"
  | "related_episode";

export interface GraphNode {
  readonly id: string;
  readonly type: GraphNodeType;
  readonly label: string;
  readonly subtitle: string;
  readonly year?: number;
  readonly weight: number;
  readonly linkedEpisodeYears: readonly number[];
}

export interface GraphEdge {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  readonly type: GraphEdgeType;
}

export interface GraphData {
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
  readonly adjacency: Readonly<Record<string, readonly string[]>>;
}

export interface ProgramSpecial {
  readonly slug: string;
  readonly title: string;
  readonly sourceUrl: string;
  readonly duration: string;
  readonly publishDate: string;
  readonly coreQuestion: string;
  readonly summary: string;
  readonly argumentSteps: ReaderEpisode["argumentSteps"];
  readonly relatedYears: readonly number[];
}

export interface WikiData {
  readonly specials: readonly ProgramSpecial[];
  readonly program: {
    readonly title: string;
    readonly host: string;
    readonly yearRange: string;
    readonly seedRange: string;
    readonly sourceUrls: Readonly<Record<string, string>>;
    readonly contentFlow: string;
  };
  readonly overview: {
    readonly seedYears: readonly number[];
    readonly episodeCount: number;
    readonly themes: readonly Theme[];
    readonly topics: readonly Topic[];
    readonly entities: readonly Entity[];
    readonly log: readonly WikiLogEntry[];
    readonly graph: GraphData;
  };
  readonly episodes: readonly Episode[];
}

export interface ReaderData {
  readonly specials: readonly ProgramSpecial[];
  readonly program: WikiData["program"];
  readonly episodes: readonly ReaderEpisode[];
  readonly themes: readonly Theme[];
  readonly topics: readonly Topic[];
  readonly entities: readonly Entity[];
  readonly log: readonly WikiLogEntry[];
}

export interface GraphPageData {
  readonly graph: GraphData;
  readonly themes: readonly Theme[];
  readonly yearBounds: {
    readonly first: number;
    readonly last: number;
  };
}
