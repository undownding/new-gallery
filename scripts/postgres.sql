CREATE TABLE IF NOT EXISTS users (
 id uuid PRIMARY KEY DEFAULT uuidv7(), "githubId" text UNIQUE, login text NOT NULL, name text, email text,
 "avatarUrl" text, "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now(),
 "lastLoginAt" timestamptz, "isCreator" smallint NOT NULL DEFAULT 0 CHECK ("isCreator" IN (0,1))
);
CREATE TABLE IF NOT EXISTS upload (
 id uuid PRIMARY KEY DEFAULT uuidv7(), key text NOT NULL, "eTag" text, size integer, url text,
 "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now(),
 "userId" uuid REFERENCES users(id), width integer NOT NULL, height integer NOT NULL, mime text NOT NULL
);
CREATE TABLE IF NOT EXISTS article (
 id uuid PRIMARY KEY DEFAULT uuidv7(), title text, text text NOT NULL, "isPublic" smallint NOT NULL DEFAULT 0 CHECK ("isPublic" IN (0,1)),
 "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now(),
 "authorId" uuid NOT NULL REFERENCES users(id), "thumbnailId" uuid REFERENCES upload(id)
);
CREATE INDEX IF NOT EXISTS feed ON article("isPublic",id);
CREATE INDEX IF NOT EXISTS personal ON article("authorId",id);
CREATE TABLE IF NOT EXISTS article_media_assets (
 "articleId" uuid REFERENCES article(id), "uploadId" uuid REFERENCES upload(id), position integer NOT NULL, PRIMARY KEY("articleId","uploadId")
);
CREATE TABLE IF NOT EXISTS article_source_assets (
 "articleId" uuid REFERENCES article(id), "uploadId" uuid REFERENCES upload(id), position integer NOT NULL, PRIMARY KEY("articleId","uploadId")
);
CREATE INDEX IF NOT EXISTS media_upload ON article_media_assets("uploadId");
CREATE INDEX IF NOT EXISTS source_upload ON article_source_assets("uploadId");
CREATE TABLE IF NOT EXISTS legacy (kind text, "oldId" uuid, id uuid UNIQUE, PRIMARY KEY(kind,"oldId"));
CREATE TABLE IF NOT EXISTS sessions ("tokenHash" text PRIMARY KEY, "userId" uuid REFERENCES users(id), expires timestamptz NOT NULL);
