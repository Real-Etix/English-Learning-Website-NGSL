declare module "wink-lemmatizer" {
  const lemmatize: Record<"verb" | "noun" | "adjective", (form: string) => string>;
  export default lemmatize;
}
