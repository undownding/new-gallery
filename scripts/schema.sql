PRAGMA foreign_keys = ON;
CREATE TABLE users (
 id TEXT PRIMARY KEY, githubId TEXT UNIQUE, login TEXT NOT NULL, name TEXT, email TEXT,
 avatarUrl TEXT, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL, lastLoginAt TEXT,
 isCreator INTEGER NOT NULL CHECK (isCreator IN (0,1))
);
CREATE TABLE upload (
 id TEXT PRIMARY KEY, key TEXT NOT NULL, eTag TEXT, size INTEGER, url TEXT,
 createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL, userId TEXT REFERENCES users(id),
 width INTEGER, height INTEGER, mime TEXT
);
CREATE TABLE article (
 id TEXT PRIMARY KEY, title TEXT, text TEXT NOT NULL, isPublic INTEGER NOT NULL CHECK (isPublic IN (0,1)),
 createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL, authorId TEXT NOT NULL REFERENCES users(id),
 thumbnailId TEXT REFERENCES upload(id)
);
CREATE INDEX feed ON article(isPublic,id);
CREATE INDEX personal ON article(authorId,id);
CREATE TABLE article_media_assets (
 articleId TEXT REFERENCES article(id), uploadId TEXT REFERENCES upload(id), PRIMARY KEY(articleId,uploadId)
);
CREATE TABLE article_source_assets (
 articleId TEXT REFERENCES article(id), uploadId TEXT REFERENCES upload(id), PRIMARY KEY(articleId,uploadId)
);
CREATE INDEX media_upload ON article_media_assets(uploadId);
CREATE INDEX source_upload ON article_source_assets(uploadId);
CREATE TABLE legacy (kind TEXT, oldId TEXT, id TEXT UNIQUE, PRIMARY KEY(kind,oldId));
CREATE TABLE sessions (tokenHash TEXT PRIMARY KEY, userId TEXT REFERENCES users(id), expires INTEGER NOT NULL);
