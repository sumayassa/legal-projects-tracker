-- Legal projects tracker: full database setup in one script (tables, workbook lists, response-time
-- targets, the mailbox agent's account) plus the test-mode functions for n8n.
-- Run it ONCE in an EMPTY database, for example one created with:  CREATE DATABASE legal_tracker;
-- Works from psql, pgAdmin, DBeaver, or an n8n Postgres node ("Execute a SQL query").
-- Generated from the backend's migrations (db/tools/build-test-setup.sh), so the backend can later
-- use this same database: it will see its migrations as already applied.

--
-- PostgreSQL database dump
--


-- Dumped from database version 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)
-- Dumped by pg_dump version 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)

SET search_path = public;
SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: EmailStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."EmailStatus" AS ENUM (
    'APPLIED',
    'PENDING_REVIEW',
    'IGNORED',
    'FAILED',
    'DISMISSED'
);


--
-- Name: EventKind; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."EventKind" AS ENUM (
    'CREATED',
    'STATUS_CHANGED',
    'ACTION',
    'ROUND_OPENED',
    'ROUND_REPLIED',
    'FIELD_EDITED',
    'ACCESS_CHANGED',
    'TRANSFERRED',
    'TEAM_CHANGED'
);


--
-- Name: EventSource; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."EventSource" AS ENUM (
    'USER',
    'AGENT',
    'SYSTEM'
);


--
-- Name: Holder; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."Holder" AS ENUM (
    'OFFICE',
    'ENTITY',
    'SECTOR',
    'STOPPED',
    'CLOSED'
);


--
-- Name: Nature; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."Nature" AS ENUM (
    'LEGISLATIVE',
    'NON_LEGISLATIVE'
);


--
-- Name: OrgLevel; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."OrgLevel" AS ENUM (
    'GENERAL',
    'SECTOR',
    'DEPARTMENT'
);


--
-- Name: Role; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."Role" AS ENUM (
    'EXECUTIVE',
    'ASSISTANT',
    'ADMIN'
);


--
-- Name: SectorLevel; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."SectorLevel" AS ENUM (
    'SECTOR',
    'DEPARTMENT'
);


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: AuditLog; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AuditLog" (
    id integer NOT NULL,
    "userId" integer,
    action text NOT NULL,
    entity text NOT NULL,
    "entityId" text NOT NULL,
    before jsonb,
    after jsonb,
    at timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: AuditLog_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."AuditLog_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: AuditLog_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."AuditLog_id_seq" OWNED BY public."AuditLog".id;


--
-- Name: Channel; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Channel" (
    id integer NOT NULL,
    "nameAr" text NOT NULL,
    active boolean DEFAULT true NOT NULL
);


--
-- Name: Channel_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."Channel_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: Channel_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."Channel_id_seq" OWNED BY public."Channel".id;


--
-- Name: ChatConversation; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ChatConversation" (
    id integer NOT NULL,
    owner text NOT NULL,
    title text NOT NULL,
    "titleSource" text DEFAULT 'QUESTION'::text NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "userId" integer
);


--
-- Name: ChatConversation_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."ChatConversation_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ChatConversation_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."ChatConversation_id_seq" OWNED BY public."ChatConversation".id;


--
-- Name: ChatMessage; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ChatMessage" (
    id integer NOT NULL,
    "conversationId" integer NOT NULL,
    question text NOT NULL,
    answer text NOT NULL,
    failed boolean DEFAULT false NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    rating smallint,
    "ratedAt" timestamp(3) without time zone,
    suggestions jsonb
);


--
-- Name: ChatMessage_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."ChatMessage_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ChatMessage_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."ChatMessage_id_seq" OWNED BY public."ChatMessage".id;


--
-- Name: ClassificationRule; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ClassificationRule" (
    id integer NOT NULL,
    phrase text NOT NULL,
    target text NOT NULL,
    value text NOT NULL,
    weight integer DEFAULT 1 NOT NULL,
    scope text DEFAULT 'ANY'::text NOT NULL,
    note text,
    active boolean DEFAULT true NOT NULL
);


--
-- Name: ClassificationRule_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."ClassificationRule_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ClassificationRule_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."ClassificationRule_id_seq" OWNED BY public."ClassificationRule".id;


--
-- Name: Entity; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Entity" (
    id integer NOT NULL,
    "nameAr" text NOT NULL,
    active boolean DEFAULT true NOT NULL
);


--
-- Name: Entity_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."Entity_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: Entity_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."Entity_id_seq" OWNED BY public."Entity".id;


--
-- Name: Feedback; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Feedback" (
    id integer NOT NULL,
    author text NOT NULL,
    "userId" integer,
    kind text NOT NULL,
    priority text NOT NULL,
    status text DEFAULT 'NEW'::text NOT NULL,
    page text NOT NULL,
    url text,
    "projectRef" text,
    "checkNo" integer,
    comment text NOT NULL,
    screenshot bytea,
    "screenshotType" text,
    reply text,
    "updatedBy" text,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "itsdStatus" text,
    "itsdAt" timestamp(3) without time zone,
    "itsdTo" text,
    "itsdError" text
);


--
-- Name: Feedback_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."Feedback_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: Feedback_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."Feedback_id_seq" OWNED BY public."Feedback".id;


--
-- Name: Holiday; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Holiday" (
    date date NOT NULL,
    "nameAr" text NOT NULL
);


--
-- Name: InboundEmail; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."InboundEmail" (
    id integer NOT NULL,
    "messageId" text NOT NULL,
    "fromAddress" text NOT NULL,
    subject text NOT NULL,
    "receivedAt" timestamp(3) without time zone NOT NULL,
    "bodyText" text,
    model text,
    extraction jsonb,
    "finalExtraction" jsonb,
    edited boolean DEFAULT false NOT NULL,
    confidence double precision,
    intent text,
    status public."EmailStatus" NOT NULL,
    reason text,
    "projectId" integer,
    "reviewedById" integer,
    "reviewedAt" timestamp(3) without time zone,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "webLink" text,
    attachments jsonb,
    recipients jsonb,
    "attachmentText" text,
    chain jsonb,
    "pdfReview" text,
    "pdfReviewAt" timestamp(3) without time zone,
    "pdfReviewBy" text,
    "readCheck" jsonb
);


--
-- Name: InboundEmail_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."InboundEmail_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: InboundEmail_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."InboundEmail_id_seq" OWNED BY public."InboundEmail".id;


--
-- Name: MailboxRole; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MailboxRole" (
    id integer NOT NULL,
    address text NOT NULL,
    names text[] DEFAULT ARRAY[]::text[],
    role text NOT NULL,
    "orgUnitCode" text,
    "typeCode" text,
    note text,
    active boolean DEFAULT true NOT NULL
);


--
-- Name: MailboxRole_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."MailboxRole_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: MailboxRole_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."MailboxRole_id_seq" OWNED BY public."MailboxRole".id;


--
-- Name: OrgUnit; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."OrgUnit" (
    id integer NOT NULL,
    code text NOT NULL,
    "nameAr" text NOT NULL,
    level public."OrgLevel" NOT NULL,
    "parentId" integer,
    "sortOrder" integer NOT NULL,
    active boolean DEFAULT true NOT NULL,
    "leadMemberId" integer
);


--
-- Name: OrgUnit_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."OrgUnit_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: OrgUnit_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."OrgUnit_id_seq" OWNED BY public."OrgUnit".id;


--
-- Name: Project; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Project" (
    id integer NOT NULL,
    ref text NOT NULL,
    title text NOT NULL,
    "typeId" integer NOT NULL,
    "statusId" integer NOT NULL,
    "entityId" integer,
    "sectorId" integer,
    "channelId" integer,
    nature public."Nature",
    "firstReceivedAt" date,
    "targetDate" date,
    "lastAction" text,
    confidential boolean DEFAULT false NOT NULL,
    extra jsonb,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL,
    "orgUnitId" integer,
    workers jsonb
);


--
-- Name: ProjectAccess; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ProjectAccess" (
    "projectId" integer NOT NULL,
    "userId" integer NOT NULL,
    "grantedById" integer,
    "grantedAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: ProjectEvent; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ProjectEvent" (
    id integer NOT NULL,
    "projectId" integer NOT NULL,
    kind public."EventKind" NOT NULL,
    text text NOT NULL,
    data jsonb,
    source public."EventSource" DEFAULT 'USER'::public."EventSource" NOT NULL,
    "actorUserId" integer,
    "emailId" integer,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: ProjectEvent_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."ProjectEvent_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ProjectEvent_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."ProjectEvent_id_seq" OWNED BY public."ProjectEvent".id;


--
-- Name: ProjectMember; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ProjectMember" (
    "projectId" integer NOT NULL,
    "teamMemberId" integer NOT NULL,
    "isLead" boolean DEFAULT false NOT NULL,
    task text
);


--
-- Name: ProjectType; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ProjectType" (
    id integer NOT NULL,
    code text NOT NULL,
    "nameAr" text NOT NULL,
    layout text NOT NULL,
    "refPrefix" text NOT NULL,
    "sortOrder" integer NOT NULL,
    "hasNature" boolean DEFAULT false NOT NULL
);


--
-- Name: ProjectType_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."ProjectType_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ProjectType_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."ProjectType_id_seq" OWNED BY public."ProjectType".id;


--
-- Name: Project_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."Project_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: Project_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."Project_id_seq" OWNED BY public."Project".id;


--
-- Name: RefCounter; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."RefCounter" (
    prefix text NOT NULL,
    year integer NOT NULL,
    last integer NOT NULL
);


--
-- Name: Round; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Round" (
    id integer NOT NULL,
    "projectId" integer NOT NULL,
    number integer NOT NULL,
    "receivedAt" date NOT NULL,
    "repliedAt" date,
    note text
);


--
-- Name: Round_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."Round_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: Round_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."Round_id_seq" OWNED BY public."Round".id;


--
-- Name: Sector; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Sector" (
    id integer NOT NULL,
    "nameAr" text NOT NULL,
    active boolean DEFAULT true NOT NULL,
    level public."SectorLevel" DEFAULT 'SECTOR'::public."SectorLevel" NOT NULL,
    "parentId" integer,
    "sortOrder" integer DEFAULT 0 NOT NULL
);


--
-- Name: Sector_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."Sector_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: Sector_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."Sector_id_seq" OWNED BY public."Sector".id;


--
-- Name: SlaRule; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."SlaRule" (
    id integer NOT NULL,
    nature public."Nature",
    "workingDays" integer NOT NULL,
    "orgUnitId" integer NOT NULL
);


--
-- Name: SlaRule_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."SlaRule_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: SlaRule_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."SlaRule_id_seq" OWNED BY public."SlaRule".id;


--
-- Name: Status; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Status" (
    id integer NOT NULL,
    code text NOT NULL,
    "nameAr" text NOT NULL,
    holder public."Holder" NOT NULL,
    "sortOrder" integer NOT NULL
);


--
-- Name: Status_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."Status_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: Status_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."Status_id_seq" OWNED BY public."Status".id;


--
-- Name: TeamMember; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TeamMember" (
    id integer NOT NULL,
    "nameAr" text NOT NULL,
    email text,
    "userId" integer,
    active boolean DEFAULT true NOT NULL,
    aliases text[] DEFAULT ARRAY[]::text[],
    "orgUnitId" integer
);


--
-- Name: TeamMember_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."TeamMember_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: TeamMember_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."TeamMember_id_seq" OWNED BY public."TeamMember".id;


--
-- Name: User; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."User" (
    id integer NOT NULL,
    "entraOid" text,
    email text NOT NULL,
    "displayName" text NOT NULL,
    role public."Role" DEFAULT 'EXECUTIVE'::public."Role" NOT NULL,
    active boolean DEFAULT true NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: UserPreference; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."UserPreference" (
    owner text NOT NULL,
    "userId" integer,
    language text DEFAULT 'ar'::text NOT NULL,
    "updatedAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: User_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."User_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: User_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."User_id_seq" OWNED BY public."User".id;


--
-- Name: _prisma_migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public._prisma_migrations (
    id character varying(36) NOT NULL,
    checksum character varying(64) NOT NULL,
    finished_at timestamp with time zone,
    migration_name character varying(255) NOT NULL,
    logs text,
    rolled_back_at timestamp with time zone,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    applied_steps_count integer DEFAULT 0 NOT NULL
);


--
-- Name: AuditLog id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AuditLog" ALTER COLUMN id SET DEFAULT nextval('public."AuditLog_id_seq"'::regclass);


--
-- Name: Channel id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Channel" ALTER COLUMN id SET DEFAULT nextval('public."Channel_id_seq"'::regclass);


--
-- Name: ChatConversation id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ChatConversation" ALTER COLUMN id SET DEFAULT nextval('public."ChatConversation_id_seq"'::regclass);


--
-- Name: ChatMessage id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ChatMessage" ALTER COLUMN id SET DEFAULT nextval('public."ChatMessage_id_seq"'::regclass);


--
-- Name: ClassificationRule id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ClassificationRule" ALTER COLUMN id SET DEFAULT nextval('public."ClassificationRule_id_seq"'::regclass);


--
-- Name: Entity id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Entity" ALTER COLUMN id SET DEFAULT nextval('public."Entity_id_seq"'::regclass);


--
-- Name: Feedback id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Feedback" ALTER COLUMN id SET DEFAULT nextval('public."Feedback_id_seq"'::regclass);


--
-- Name: InboundEmail id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."InboundEmail" ALTER COLUMN id SET DEFAULT nextval('public."InboundEmail_id_seq"'::regclass);


--
-- Name: MailboxRole id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MailboxRole" ALTER COLUMN id SET DEFAULT nextval('public."MailboxRole_id_seq"'::regclass);


--
-- Name: OrgUnit id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."OrgUnit" ALTER COLUMN id SET DEFAULT nextval('public."OrgUnit_id_seq"'::regclass);


--
-- Name: Project id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Project" ALTER COLUMN id SET DEFAULT nextval('public."Project_id_seq"'::regclass);


--
-- Name: ProjectEvent id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ProjectEvent" ALTER COLUMN id SET DEFAULT nextval('public."ProjectEvent_id_seq"'::regclass);


--
-- Name: ProjectType id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ProjectType" ALTER COLUMN id SET DEFAULT nextval('public."ProjectType_id_seq"'::regclass);


--
-- Name: Round id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Round" ALTER COLUMN id SET DEFAULT nextval('public."Round_id_seq"'::regclass);


--
-- Name: Sector id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Sector" ALTER COLUMN id SET DEFAULT nextval('public."Sector_id_seq"'::regclass);


--
-- Name: SlaRule id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."SlaRule" ALTER COLUMN id SET DEFAULT nextval('public."SlaRule_id_seq"'::regclass);


--
-- Name: Status id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Status" ALTER COLUMN id SET DEFAULT nextval('public."Status_id_seq"'::regclass);


--
-- Name: TeamMember id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TeamMember" ALTER COLUMN id SET DEFAULT nextval('public."TeamMember_id_seq"'::regclass);


--
-- Name: User id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."User" ALTER COLUMN id SET DEFAULT nextval('public."User_id_seq"'::regclass);


--
-- Data for Name: AuditLog; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: Channel; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public."Channel" VALUES (1, 'البريد الإلكتروني', true);
INSERT INTO public."Channel" VALUES (2, 'EACS', true);
INSERT INTO public."Channel" VALUES (3, 'إعداد داخلي', true);
INSERT INTO public."Channel" VALUES (4, 'كتاب رسمي', true);
INSERT INTO public."Channel" VALUES (5, 'قرار لجنة فرعية', true);
INSERT INTO public."Channel" VALUES (6, 'توجيه', true);


--
-- Data for Name: ChatConversation; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: ChatMessage; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: ClassificationRule; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public."ClassificationRule" VALUES (1, 'قرار المجلس التنفيذي', 'TYPE', 'COUNCIL_DECISIONS', 4, 'ANY', NULL, true);
INSERT INTO public."ClassificationRule" VALUES (2, 'قرار مجلس تنفيذي', 'TYPE', 'COUNCIL_DECISIONS', 4, 'ANY', NULL, true);
INSERT INTO public."ClassificationRule" VALUES (3, 'مشروع قرار المجلس التنفيذي', 'TYPE', 'COUNCIL_DECISIONS', 2, 'ANY', NULL, true);
INSERT INTO public."ClassificationRule" VALUES (4, 'للعرض على المجلس التنفيذي', 'TYPE', 'COUNCIL_DECISIONS', 3, 'ANY', NULL, true);
INSERT INTO public."ClassificationRule" VALUES (5, 'العرض على المجلس التنفيذي', 'TYPE', 'COUNCIL_DECISIONS', 3, 'ANY', NULL, true);
INSERT INTO public."ClassificationRule" VALUES (6, 'مذكرة للمجلس التنفيذي', 'TYPE', 'COUNCIL_DECISIONS', 3, 'ANY', NULL, true);
INSERT INTO public."ClassificationRule" VALUES (7, 'مذكرة عرض على المجلس التنفيذي', 'TYPE', 'COUNCIL_DECISIONS', 3, 'ANY', NULL, true);
INSERT INTO public."ClassificationRule" VALUES (8, 'موافقة المجلس التنفيذي', 'TYPE', 'COUNCIL_DECISIONS', 2, 'ANY', NULL, true);
INSERT INTO public."ClassificationRule" VALUES (9, 'اعتماد المجلس التنفيذي', 'TYPE', 'COUNCIL_DECISIONS', 2, 'ANY', NULL, true);
INSERT INTO public."ClassificationRule" VALUES (10, 'جدول أعمال المجلس التنفيذي', 'TYPE', 'COUNCIL_DECISIONS', 2, 'ANY', NULL, true);
INSERT INTO public."ClassificationRule" VALUES (11, 'قرار المجلس التنفيذي', 'TYPE', 'COUNCIL_DECISIONS', 3, 'SUBJECT', 'في الموضوع يرجّح أكثر', true);
INSERT INTO public."ClassificationRule" VALUES (12, 'قرار إداري', 'TYPE', 'COUNCIL_DECISIONS', 3, 'ANY', 'قرارات المجلس التنفيذي ذات الطابع الإداري (حسب ملاحظة المستخدم 24 نوفمبر)', true);
INSERT INTO public."ClassificationRule" VALUES (13, 'الأمانة العامة للمجلس التنفيذي', 'TYPE', 'COUNCIL_DECISIONS', 2, 'LETTERHEAD', 'ترويسة الأمانة العامة', true);
INSERT INTO public."ClassificationRule" VALUES (14, 'تفويض الصلاحيات', 'TYPE', 'COUNCIL_DECISIONS', 2, 'ANY', 'قرارات التفويض تصدر عادة عن المجلس التنفيذي', true);
INSERT INTO public."ClassificationRule" VALUES (15, 'تفويض صلاحيات', 'TYPE', 'COUNCIL_DECISIONS', 2, 'ANY', NULL, true);
INSERT INTO public."ClassificationRule" VALUES (16, 'قرار رئيس المجلس التنفيذي', 'TYPE', 'CHAIRMAN_DECISIONS', 6, 'ANY', NULL, true);
INSERT INTO public."ClassificationRule" VALUES (17, 'قرار رئيس المجلس التنفيذي', 'TYPE', 'CHAIRMAN_DECISIONS', 3, 'SUBJECT', NULL, true);
INSERT INTO public."ClassificationRule" VALUES (18, 'سمو رئيس المجلس التنفيذي', 'TYPE', 'CHAIRMAN_DECISIONS', 2, 'ANY', NULL, true);
INSERT INTO public."ClassificationRule" VALUES (19, 'مرسوم أميري', 'TYPE', 'EMIRI_DECREES', 7, 'ANY', NULL, true);
INSERT INTO public."ClassificationRule" VALUES (20, 'مرسوم اميري', 'TYPE', 'EMIRI_DECREES', 7, 'ANY', NULL, true);
INSERT INTO public."ClassificationRule" VALUES (21, 'مشروع قانون', 'TYPE', 'LAWS', 5, 'ANY', NULL, true);
INSERT INTO public."ClassificationRule" VALUES (22, 'قانون بشأن', 'TYPE', 'LAWS', 3, 'ANY', NULL, true);
INSERT INTO public."ClassificationRule" VALUES (23, 'قانون رقم', 'TYPE', 'LAWS', 3, 'ANY', NULL, true);
INSERT INTO public."ClassificationRule" VALUES (24, 'اللائحة التنفيذية', 'TYPE', 'REGULATIONS', 4, 'ANY', NULL, true);
INSERT INTO public."ClassificationRule" VALUES (25, 'لائحة تنفيذية', 'TYPE', 'REGULATIONS', 4, 'ANY', NULL, true);
INSERT INTO public."ClassificationRule" VALUES (26, 'تعميم', 'TYPE', 'CIRCULARS', 3, 'SUBJECT', NULL, true);
INSERT INTO public."ClassificationRule" VALUES (27, 'محضر اجتماع', 'TYPE', 'MEETINGS', 5, 'SUBJECT', NULL, true);
INSERT INTO public."ClassificationRule" VALUES (28, 'اجتماع لجنة', 'TYPE', 'MEETINGS', 3, 'SUBJECT', NULL, true);
INSERT INTO public."ClassificationRule" VALUES (29, 'جدول أعمال', 'TYPE', 'MEETINGS', 2, 'SUBJECT', NULL, true);
INSERT INTO public."ClassificationRule" VALUES (30, 'دراسة مقارنة', 'TYPE', 'STUDIES', 5, 'ANY', NULL, true);
INSERT INTO public."ClassificationRule" VALUES (31, 'حل قانوني مبتكر', 'TYPE', 'SOLUTIONS', 5, 'ANY', NULL, true);
INSERT INTO public."ClassificationRule" VALUES (32, 'دراسة المشروع', 'NATURE', 'LEGISLATIVE', 5, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (33, 'دراسة مشروع', 'NATURE', 'LEGISLATIVE', 5, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (34, 'لدراسة مشروع', 'NATURE', 'LEGISLATIVE', 5, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (35, 'مراجعة مشروع', 'NATURE', 'LEGISLATIVE', 4, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (36, 'مراجعة المسودة', 'NATURE', 'LEGISLATIVE', 4, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (37, 'مسودة', 'NATURE', 'LEGISLATIVE', 2, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (38, 'مشروع قانون', 'NATURE', 'LEGISLATIVE', 3, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (39, 'مشروع مرسوم', 'NATURE', 'LEGISLATIVE', 3, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (40, 'مشروع قرار', 'NATURE', 'LEGISLATIVE', 3, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (41, 'مشروع لائحة', 'NATURE', 'LEGISLATIVE', 3, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (42, 'مشروع سياسة', 'NATURE', 'LEGISLATIVE', 3, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (43, 'مشروع دليل', 'NATURE', 'LEGISLATIVE', 3, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (44, 'الصيغة النهائية', 'NATURE', 'LEGISLATIVE', 2, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (45, 'الصياغة', 'NATURE', 'LEGISLATIVE', 2, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (46, 'النسخة المحدثة', 'NATURE', 'LEGISLATIVE', 2, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (47, 'الملاحظات على المشروع', 'NATURE', 'LEGISLATIVE', 3, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (48, 'طلب رأي', 'NATURE', 'NON_LEGISLATIVE', 4, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (49, 'طلب الرأي', 'NATURE', 'NON_LEGISLATIVE', 4, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (50, 'إبداء الرأي القانوني', 'NATURE', 'NON_LEGISLATIVE', 4, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (51, 'الرأي القانوني', 'NATURE', 'NON_LEGISLATIVE', 3, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (52, 'رأي تشريعي', 'NATURE', 'NON_LEGISLATIVE', 4, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (53, 'الرأي التشريعي', 'NATURE', 'NON_LEGISLATIVE', 4, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (54, 'استفسار', 'NATURE', 'NON_LEGISLATIVE', 3, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (55, 'الاستفسار عن', 'NATURE', 'NON_LEGISLATIVE', 4, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (56, 'مدى جواز', 'NATURE', 'NON_LEGISLATIVE', 4, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (57, 'مدى إمكانية', 'NATURE', 'NON_LEGISLATIVE', 3, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (58, 'موافاتنا بنسخة', 'NATURE', 'NON_LEGISLATIVE', 6, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (59, 'موافاتهم بنسخة', 'NATURE', 'NON_LEGISLATIVE', 6, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (60, 'تزويدنا بنسخة', 'NATURE', 'NON_LEGISLATIVE', 6, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (61, 'تزويدهم بنسخة', 'NATURE', 'NON_LEGISLATIVE', 6, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (62, 'تزويدنا بالقانون', 'NATURE', 'NON_LEGISLATIVE', 6, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (63, 'موافاتنا بالقوانين', 'NATURE', 'NON_LEGISLATIVE', 6, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (64, 'موافاتنا بالمستندات', 'NATURE', 'NON_LEGISLATIVE', 6, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (65, 'تزويدنا بالمستندات', 'NATURE', 'NON_LEGISLATIVE', 6, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (66, 'نسخة من القانون', 'NATURE', 'NON_LEGISLATIVE', 4, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (67, 'نسخة من القرار', 'NATURE', 'NON_LEGISLATIVE', 3, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (68, 'مشروع القرار', 'NATURE', 'LEGISLATIVE', 3, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (69, 'مشروع القانون', 'NATURE', 'LEGISLATIVE', 3, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (70, 'مشروع المرسوم', 'NATURE', 'LEGISLATIVE', 3, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (71, 'مشروع اللائحة', 'NATURE', 'LEGISLATIVE', 3, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (72, 'المسودة المرفقة', 'NATURE', 'LEGISLATIVE', 3, 'ANY', '26 Nov 2026: request kind', true);
INSERT INTO public."ClassificationRule" VALUES (73, 'دراسة ومراجعة', 'NATURE', 'LEGISLATIVE', 3, 'ANY', '26 Nov 2026: request kind', true);


--
-- Data for Name: Entity; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public."Entity" VALUES (1, 'الاسطبلات الأميرية', true);
INSERT INTO public."Entity" VALUES (2, 'الأكاديمية الوطنية لتنمية الطفولة', true);
INSERT INTO public."Entity" VALUES (3, 'الصندوق الدولي للحفاظ على الحبارى', true);
INSERT INTO public."Entity" VALUES (4, 'القيادة العامة لشرطة أبوظبي', true);
INSERT INTO public."Entity" VALUES (5, 'المجلس الأعلى للشؤون المالية والاقتصادية', true);
INSERT INTO public."Entity" VALUES (6, 'المركز الوطني للتأهيل – أبوظبي', true);
INSERT INTO public."Entity" VALUES (7, 'المؤسسة العامة لحديقة الحيوان والأحياء المائية بالعين', true);
INSERT INTO public."Entity" VALUES (8, 'أكاديمية ربدان', true);
INSERT INTO public."Entity" VALUES (9, 'بلدية مدينة العين', true);
INSERT INTO public."Entity" VALUES (10, 'بلدية مدينة أبوظبي', true);
INSERT INTO public."Entity" VALUES (11, 'بلدية منطقة الظفرة', true);
INSERT INTO public."Entity" VALUES (12, 'جامعة السوربون أبوظبي', true);
INSERT INTO public."Entity" VALUES (13, 'جامعة خليفة للعلوم والتكنولوجيا', true);
INSERT INTO public."Entity" VALUES (14, 'جامعة محمد بن زايد للذكاء الاصطناعي', true);
INSERT INTO public."Entity" VALUES (15, 'جامعة محمد بن زايد للعلوم الإنسانية', true);
INSERT INTO public."Entity" VALUES (16, 'جهاز أبوظبي للاستثمار', true);
INSERT INTO public."Entity" VALUES (17, 'جهاز أبوظبي للمحاسبة', true);
INSERT INTO public."Entity" VALUES (18, 'دائرة البلديات والنقل', true);
INSERT INTO public."Entity" VALUES (19, 'دائرة التعليم والمعرفة', true);
INSERT INTO public."Entity" VALUES (20, 'دائرة التمكين الحكومي', true);
INSERT INTO public."Entity" VALUES (21, 'دائرة التنمية الاقتصادية', true);
INSERT INTO public."Entity" VALUES (22, 'دائرة الثقافة والسياحة', true);
INSERT INTO public."Entity" VALUES (23, 'دائرة الصحة', true);
INSERT INTO public."Entity" VALUES (24, 'دائرة الطاقة', true);
INSERT INTO public."Entity" VALUES (25, 'دائرة القضاء – أبوظبي', true);
INSERT INTO public."Entity" VALUES (26, 'دائرة المالية', true);
INSERT INTO public."Entity" VALUES (27, 'دائرة تنمية المجتمع', true);
INSERT INTO public."Entity" VALUES (28, 'ديوان ممثل الحاكم في منطقة الظفرة', true);
INSERT INTO public."Entity" VALUES (29, 'ديوان ممثل الحاكم في منطقة العين', true);
INSERT INTO public."Entity" VALUES (30, 'ديوان ولي العهد', true);
INSERT INTO public."Entity" VALUES (31, 'سوق أبوظبي العالمي', true);
INSERT INTO public."Entity" VALUES (32, 'شركة أبوظبي التنموية القابضة', true);
INSERT INTO public."Entity" VALUES (33, 'شركة بترول أبوظبي الوطنية (أدنوك)', true);
INSERT INTO public."Entity" VALUES (34, 'شركة مبادلة للاستثمار', true);
INSERT INTO public."Entity" VALUES (35, 'صندوق أبوظبي للتقاعد', true);
INSERT INTO public."Entity" VALUES (36, 'صندوق أبوظبي للتنمية', true);
INSERT INTO public."Entity" VALUES (37, 'صندوق خليفة لتطوير المشاريع', true);
INSERT INTO public."Entity" VALUES (38, 'غرفة تجارة وصناعة أبوظبي', true);
INSERT INTO public."Entity" VALUES (39, 'كلية الإمارات للتطوير التربوي', true);
INSERT INTO public."Entity" VALUES (40, 'مجلس الذكاء الاصطناعي والتكنولوجيا المتقدمة', true);
INSERT INTO public."Entity" VALUES (41, 'مجلس أبحاث التكنولوجيا المتطورة', true);
INSERT INTO public."Entity" VALUES (42, 'مجلس أبوظبي الرياضي', true);
INSERT INTO public."Entity" VALUES (43, 'مجلس أبوظبي للجودة والمطابقة', true);
INSERT INTO public."Entity" VALUES (44, 'مركز الإحصاء – أبوظبي', true);
INSERT INTO public."Entity" VALUES (45, 'مركز النقل المتكامل', true);
INSERT INTO public."Entity" VALUES (46, 'مركز إدارة الطوارئ والأزمات والكوارث لإمارة أبوظبي', true);
INSERT INTO public."Entity" VALUES (47, 'مركز أبوظبي لإدارة المواد الخطرة', true);
INSERT INTO public."Entity" VALUES (48, 'مركز أبوظبي للتعليم والتدريب التقني والمهني', true);
INSERT INTO public."Entity" VALUES (49, 'مركز أبوظبي للصحة العامة', true);
INSERT INTO public."Entity" VALUES (50, 'مركز أبوظبي للغة العربية', true);
INSERT INTO public."Entity" VALUES (51, 'مركز أبوظبي للمشاريع والبنية التحتية', true);
INSERT INTO public."Entity" VALUES (52, 'مركز بيت العائلة الإبراهيمية', true);
INSERT INTO public."Entity" VALUES (53, 'معهد التكنولوجيا التطبيقية', true);
INSERT INTO public."Entity" VALUES (54, 'معهد أبوظبي للتعليم والتدريب المهني', true);
INSERT INTO public."Entity" VALUES (55, 'مكتب أبوظبي الإعلامي', true);
INSERT INTO public."Entity" VALUES (56, 'مكتب أبوظبي التنفيذي', true);
INSERT INTO public."Entity" VALUES (57, 'مكتب أبوظبي للاستثمار', true);
INSERT INTO public."Entity" VALUES (58, 'مكتب رئيس المجلس التنفيذي', true);
INSERT INTO public."Entity" VALUES (59, 'مؤسسة التنمية الأسرية', true);
INSERT INTO public."Entity" VALUES (60, 'مؤسسة زايد العليا لأصحاب الهمم', true);
INSERT INTO public."Entity" VALUES (61, 'نادي تراث الإمارات', true);
INSERT INTO public."Entity" VALUES (62, 'نادي ربدان للفروسية', true);
INSERT INTO public."Entity" VALUES (63, 'هيئة الإعلام الإبداعي', true);
INSERT INTO public."Entity" VALUES (64, 'هيئة الأوقاف وإدارة أموال القصر', true);
INSERT INTO public."Entity" VALUES (65, 'هيئة البيئة - أبوظبي', true);
INSERT INTO public."Entity" VALUES (66, 'هيئة الرعاية الأسرية', true);
INSERT INTO public."Entity" VALUES (67, 'هيئة المساهمات المجتمعية "معاً"', true);
INSERT INTO public."Entity" VALUES (68, 'هيئة أبوظبي للإسكان', true);
INSERT INTO public."Entity" VALUES (69, 'هيئة أبوظبي للتراث', true);
INSERT INTO public."Entity" VALUES (70, 'هيئة أبوظبي للدعم الاجتماعي', true);
INSERT INTO public."Entity" VALUES (71, 'هيئة أبوظبي للدفاع المدني', true);
INSERT INTO public."Entity" VALUES (72, 'هيئة أبوظبي للزراعة والسلامة الغذائية', true);
INSERT INTO public."Entity" VALUES (73, 'هيئة أبوظبي للطفولة المبكرة', true);
INSERT INTO public."Entity" VALUES (74, 'الإدارة العامة للجمارك', true);
INSERT INTO public."Entity" VALUES (75, 'هيئة حديقة العلوم - أبوظبي', true);


--
-- Data for Name: Feedback; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: Holiday; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: InboundEmail; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: MailboxRole; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public."MailboxRole" VALUES (1, 'legaloperations@ecouncil.ae', '{"Legal Operations","العمليات القانونية"}', 'OPERATIONS', NULL, NULL, NULL, true);
INSERT INTO public."MailboxRole" VALUES (2, 'legislationsteam2@ecouncil.ae', '{"Legislations Team 2",LegislationsTeam2}', 'DEPARTMENT_TEAM', NULL, NULL, NULL, true);


--
-- Data for Name: OrgUnit; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public."OrgUnit" VALUES (1, 'LEGAL_AFFAIRS', 'الشؤون القانونية والتشريعات', 'GENERAL', NULL, 1, true, NULL);
INSERT INTO public."OrgUnit" VALUES (2, 'SECTOR_ADVISORY', 'قطاع الاستشارات القانونية', 'SECTOR', 1, 2, true, NULL);
INSERT INTO public."OrgUnit" VALUES (3, 'DEPT_ADVISORY', 'إدارة الاستشارات القانونية', 'DEPARTMENT', 2, 3, true, NULL);
INSERT INTO public."OrgUnit" VALUES (4, 'DEPT_DECISIONS', 'إدارة القرارات', 'DEPARTMENT', 2, 4, true, NULL);
INSERT INTO public."OrgUnit" VALUES (5, 'SECTOR_LEGISLATION', 'قطاع التشريعات', 'SECTOR', 1, 5, true, NULL);
INSERT INTO public."OrgUnit" VALUES (6, 'DEPT_LOCAL_LEGISLATION', 'إدارة التشريعات المحلية', 'DEPARTMENT', 5, 6, true, NULL);
INSERT INTO public."OrgUnit" VALUES (7, 'DEPT_FEDERAL_LEGISLATION', 'إدارة التشريعات الاتحادية', 'DEPARTMENT', 5, 7, true, NULL);


--
-- Data for Name: Project; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: ProjectAccess; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: ProjectEvent; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: ProjectMember; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: ProjectType; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public."ProjectType" VALUES (1, 'LAWS', 'القوانين', 'A', 'ق', 1, false);
INSERT INTO public."ProjectType" VALUES (2, 'EMIRI_DECREES', 'المراسيم الأميرية', 'A', 'م', 2, true);
INSERT INTO public."ProjectType" VALUES (3, 'RULER', 'حاكم أبوظبي', 'A', 'ح', 3, false);
INSERT INTO public."ProjectType" VALUES (4, 'CHAIRMAN_DECISIONS', 'قرارات رئيس المجلس التنفيذي', 'A', 'ر', 4, true);
INSERT INTO public."ProjectType" VALUES (5, 'COUNCIL_DECISIONS', 'قرارات المجلس التنفيذي', 'A', 'ت', 5, true);
INSERT INTO public."ProjectType" VALUES (6, 'REGULATIONS', 'اللوائح', 'A', 'ل', 6, false);
INSERT INTO public."ProjectType" VALUES (7, 'POLICIES', 'السياسات', 'A', 'س', 7, false);
INSERT INTO public."ProjectType" VALUES (8, 'GUIDES', 'الأدلة', 'A', 'د', 8, false);
INSERT INTO public."ProjectType" VALUES (9, 'CIRCULARS', 'التعاميم', 'A', 'ع', 9, false);
INSERT INTO public."ProjectType" VALUES (10, 'INTERNAL', 'تشريعات داخلية في المكتب', 'A', 'ن', 10, false);
INSERT INTO public."ProjectType" VALUES (11, 'OTHER', 'موضوعات أخرى', 'A', 'خ', 11, false);
INSERT INTO public."ProjectType" VALUES (12, 'MEETINGS', 'الاجتماعات', 'B', 'اج', 12, false);
INSERT INTO public."ProjectType" VALUES (13, 'STUDIES', 'الدراسات المقارنة', 'C', 'در', 13, false);
INSERT INTO public."ProjectType" VALUES (14, 'SOLUTIONS', 'الحلول القانونية المبتكرة', 'C', 'حل', 14, false);


--
-- Data for Name: RefCounter; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: Round; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: Sector; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: SlaRule; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public."SlaRule" VALUES (1, 'LEGISLATIVE', 20, 6);
INSERT INTO public."SlaRule" VALUES (2, 'NON_LEGISLATIVE', 5, 6);


--
-- Data for Name: Status; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public."Status" VALUES (1, 'UNDER_STUDY', 'قيد الدراسة', 'OFFICE', 1);
INSERT INTO public."Status" VALUES (2, 'IN_PROGRESS', 'قيد الإجراء', 'OFFICE', 2);
INSERT INTO public."Status" VALUES (3, 'WITH_ENTITY', 'مع الجهة', 'ENTITY', 3);
INSERT INTO public."Status" VALUES (4, 'WITH_SECTOR', 'مع القطاع', 'SECTOR', 4);
INSERT INTO public."Status" VALUES (5, 'STOPPED', 'موقوف', 'STOPPED', 5);
INSERT INTO public."Status" VALUES (6, 'CLOSED', 'مغلق', 'CLOSED', 6);
INSERT INTO public."Status" VALUES (7, 'ISSUED', 'صدر', 'CLOSED', 7);
INSERT INTO public."Status" VALUES (8, 'FINISHED', 'انتهى', 'CLOSED', 8);


--
-- Data for Name: TeamMember; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: User; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public."User" VALUES (1, NULL, 'agent@system.local', 'المساعد الذكي', 'ASSISTANT', true, '2026-12-07 11:32:51.284');


--
-- Data for Name: UserPreference; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: _prisma_migrations; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public._prisma_migrations VALUES ('e7a16a3c-ae8a-47e1-809b-819586e88844', 'fe40e55d495698511b63d98a316bf9a90893e32488faa397327bd430c5fd5805', '2026-12-07 11:32:50.348429+00', '20261207120000_user_language', NULL, NULL, '2026-12-07 11:32:50.345073+00', 1);
INSERT INTO public._prisma_migrations VALUES ('8573ac46-56a4-41b2-a48f-e71e27cf6a44', 'efe475cfd673b24c69c372f6ccaea4ff334cbee95d11583eef807117b56381cc', '2026-12-07 11:32:50.304283+00', '20261105095210_init', NULL, NULL, '2026-12-07 11:32:50.272039+00', 1);
INSERT INTO public._prisma_migrations VALUES ('78d990cb-684a-4d1b-ba18-e3204110ca04', 'e4406aa0fa3f7b5003327dfd00dd3cccb91a0e55844532d102220f235ae0a427', '2026-12-07 11:32:50.308946+00', '20261106053011_inbound_email', NULL, NULL, '2026-12-07 11:32:50.304614+00', 1);
INSERT INTO public._prisma_migrations VALUES ('d289b20d-1c9b-4899-bef2-e68ce9450cc8', 'fa8744cee8124c093c830d879de39870931f2e5fca34b263ba5a00e52796ee5b', '2026-12-07 11:32:50.313484+00', '20261109094455_org_units', NULL, NULL, '2026-12-07 11:32:50.309268+00', 1);
INSERT INTO public._prisma_migrations VALUES ('61b91390-7c93-4eb3-bf9c-4a2d06cb1d69', '3988e535b49fec62544fc4e265c9ca8a94061fbcd892f18f1b7971ea53161075', '2026-12-07 11:32:50.315937+00', '20261109100343_sector_tree', NULL, NULL, '2026-12-07 11:32:50.313871+00', 1);
INSERT INTO public._prisma_migrations VALUES ('4e54d5c2-4f20-4310-826a-0dfb7992d211', 'ff9ba4a610709ceb62608db675e5dc545cc7e0bff30fa099aff0141be48c1260', '2026-12-07 11:32:50.317499+00', '20261110080000_email_outlook_link', NULL, NULL, '2026-12-07 11:32:50.316289+00', 1);
INSERT INTO public._prisma_migrations VALUES ('8f1ef6d8-cde6-4999-929b-6e0c3d082cb4', '02132717dd480fe48c5400f6c9ed972d4d1dd8ad576bd3b67b723793193d102b', '2026-12-07 11:32:50.320089+00', '20261111060000_team_assignment', NULL, NULL, '2026-12-07 11:32:50.317813+00', 1);
INSERT INTO public._prisma_migrations VALUES ('5e216555-354b-4a40-8b74-f9f5af8671f3', '7c21c04b98d9f97e6526c9367500d1c6e383bfa10b051869de7d23e9c20f5389', '2026-12-07 11:32:50.325086+00', '20261124060000_email_reading', NULL, NULL, '2026-12-07 11:32:50.320421+00', 1);
INSERT INTO public._prisma_migrations VALUES ('dc52d641-6bca-4d47-a815-14003c61fdc8', 'c8db814c784aa772de5e47502c808c15a293c7504c8ffbafe41bdc64b0d466a2', '2026-12-07 11:32:50.329368+00', '20261126060000_department_targets', NULL, NULL, '2026-12-07 11:32:50.325428+00', 1);
INSERT INTO public._prisma_migrations VALUES ('b4ec534f-3da3-4736-942b-56957ffd4c95', '04a15c2b99cebf1816f7edb208b5f226ca65e379690b182291a91940630ca378', '2026-12-07 11:32:50.334495+00', '20261126080000_chat_history', NULL, NULL, '2026-12-07 11:32:50.329704+00', 1);
INSERT INTO public._prisma_migrations VALUES ('5f5ee025-ec86-4a30-a38d-4ffc6ebeccc8', '15da7fe968572b3a85b444a1bc811180584d9a9c6634e4f6be1ba2e992d87e5f', '2026-12-07 11:32:50.33719+00', '20261126100000_chat_owner', NULL, NULL, '2026-12-07 11:32:50.334813+00', 1);
INSERT INTO public._prisma_migrations VALUES ('334a5c67-cbd7-44ce-bcb2-20d5a8ad6e1d', '50d86b1a732dd37fbb5b7a34a611677c252ed8f63603658d1a666a7f9f5b9fe2', '2026-12-07 11:32:50.338813+00', '20261126120000_chat_feedback', NULL, NULL, '2026-12-07 11:32:50.337573+00', 1);
INSERT INTO public._prisma_migrations VALUES ('bd2b9ebb-b6bb-4e63-8071-c14ed0704dd3', '014d6e7aeff5d657e8696e420e3930291acf25f43dcb806f7645147bbaea2324', '2026-12-07 11:32:50.343085+00', '20261207080000_feedback', NULL, NULL, '2026-12-07 11:32:50.339338+00', 1);
INSERT INTO public._prisma_migrations VALUES ('a8134639-9fa3-4fbf-9421-d758e3d15957', '989886324d9467eda77f028490a245fb900a7829ee75175e47ee247c46f41441', '2026-12-07 11:32:50.344781+00', '20261207100000_feedback_itsd', NULL, NULL, '2026-12-07 11:32:50.343471+00', 1);


--
-- Name: AuditLog_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."AuditLog_id_seq"', 1, false);


--
-- Name: Channel_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."Channel_id_seq"', 6, true);


--
-- Name: ChatConversation_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."ChatConversation_id_seq"', 1, false);


--
-- Name: ChatMessage_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."ChatMessage_id_seq"', 1, false);


--
-- Name: ClassificationRule_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."ClassificationRule_id_seq"', 73, true);


--
-- Name: Entity_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."Entity_id_seq"', 75, true);


--
-- Name: Feedback_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."Feedback_id_seq"', 1, false);


--
-- Name: InboundEmail_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."InboundEmail_id_seq"', 1, false);


--
-- Name: MailboxRole_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."MailboxRole_id_seq"', 2, true);


--
-- Name: OrgUnit_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."OrgUnit_id_seq"', 7, true);


--
-- Name: ProjectEvent_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."ProjectEvent_id_seq"', 1, false);


--
-- Name: ProjectType_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."ProjectType_id_seq"', 14, true);


--
-- Name: Project_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."Project_id_seq"', 1, false);


--
-- Name: Round_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."Round_id_seq"', 1, false);


--
-- Name: Sector_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."Sector_id_seq"', 1, false);


--
-- Name: SlaRule_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."SlaRule_id_seq"', 2, true);


--
-- Name: Status_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."Status_id_seq"', 8, true);


--
-- Name: TeamMember_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."TeamMember_id_seq"', 1, false);


--
-- Name: User_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."User_id_seq"', 1, true);


--
-- Name: AuditLog AuditLog_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AuditLog"
    ADD CONSTRAINT "AuditLog_pkey" PRIMARY KEY (id);


--
-- Name: Channel Channel_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Channel"
    ADD CONSTRAINT "Channel_pkey" PRIMARY KEY (id);


--
-- Name: ChatConversation ChatConversation_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ChatConversation"
    ADD CONSTRAINT "ChatConversation_pkey" PRIMARY KEY (id);


--
-- Name: ChatMessage ChatMessage_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ChatMessage"
    ADD CONSTRAINT "ChatMessage_pkey" PRIMARY KEY (id);


--
-- Name: ClassificationRule ClassificationRule_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ClassificationRule"
    ADD CONSTRAINT "ClassificationRule_pkey" PRIMARY KEY (id);


--
-- Name: Entity Entity_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Entity"
    ADD CONSTRAINT "Entity_pkey" PRIMARY KEY (id);


--
-- Name: Feedback Feedback_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Feedback"
    ADD CONSTRAINT "Feedback_pkey" PRIMARY KEY (id);


--
-- Name: Holiday Holiday_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Holiday"
    ADD CONSTRAINT "Holiday_pkey" PRIMARY KEY (date);


--
-- Name: InboundEmail InboundEmail_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."InboundEmail"
    ADD CONSTRAINT "InboundEmail_pkey" PRIMARY KEY (id);


--
-- Name: MailboxRole MailboxRole_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MailboxRole"
    ADD CONSTRAINT "MailboxRole_pkey" PRIMARY KEY (id);


--
-- Name: OrgUnit OrgUnit_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."OrgUnit"
    ADD CONSTRAINT "OrgUnit_pkey" PRIMARY KEY (id);


--
-- Name: ProjectAccess ProjectAccess_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ProjectAccess"
    ADD CONSTRAINT "ProjectAccess_pkey" PRIMARY KEY ("projectId", "userId");


--
-- Name: ProjectEvent ProjectEvent_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ProjectEvent"
    ADD CONSTRAINT "ProjectEvent_pkey" PRIMARY KEY (id);


--
-- Name: ProjectMember ProjectMember_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ProjectMember"
    ADD CONSTRAINT "ProjectMember_pkey" PRIMARY KEY ("projectId", "teamMemberId");


--
-- Name: ProjectType ProjectType_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ProjectType"
    ADD CONSTRAINT "ProjectType_pkey" PRIMARY KEY (id);


--
-- Name: Project Project_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Project"
    ADD CONSTRAINT "Project_pkey" PRIMARY KEY (id);


--
-- Name: RefCounter RefCounter_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."RefCounter"
    ADD CONSTRAINT "RefCounter_pkey" PRIMARY KEY (prefix, year);


--
-- Name: Round Round_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Round"
    ADD CONSTRAINT "Round_pkey" PRIMARY KEY (id);


--
-- Name: Sector Sector_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Sector"
    ADD CONSTRAINT "Sector_pkey" PRIMARY KEY (id);


--
-- Name: SlaRule SlaRule_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."SlaRule"
    ADD CONSTRAINT "SlaRule_pkey" PRIMARY KEY (id);


--
-- Name: Status Status_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Status"
    ADD CONSTRAINT "Status_pkey" PRIMARY KEY (id);


--
-- Name: TeamMember TeamMember_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TeamMember"
    ADD CONSTRAINT "TeamMember_pkey" PRIMARY KEY (id);


--
-- Name: UserPreference UserPreference_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."UserPreference"
    ADD CONSTRAINT "UserPreference_pkey" PRIMARY KEY (owner);


--
-- Name: User User_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."User"
    ADD CONSTRAINT "User_pkey" PRIMARY KEY (id);


--
-- Name: _prisma_migrations _prisma_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public._prisma_migrations
    ADD CONSTRAINT _prisma_migrations_pkey PRIMARY KEY (id);


--
-- Name: AuditLog_entity_entityId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "AuditLog_entity_entityId_idx" ON public."AuditLog" USING btree (entity, "entityId");


--
-- Name: Channel_nameAr_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "Channel_nameAr_key" ON public."Channel" USING btree ("nameAr");


--
-- Name: ChatConversation_owner_updatedAt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "ChatConversation_owner_updatedAt_idx" ON public."ChatConversation" USING btree (owner, "updatedAt");


--
-- Name: ChatConversation_userId_updatedAt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "ChatConversation_userId_updatedAt_idx" ON public."ChatConversation" USING btree ("userId", "updatedAt");


--
-- Name: ChatMessage_conversationId_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "ChatMessage_conversationId_id_idx" ON public."ChatMessage" USING btree ("conversationId", id);


--
-- Name: ClassificationRule_phrase_target_value_scope_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "ClassificationRule_phrase_target_value_scope_key" ON public."ClassificationRule" USING btree (phrase, target, value, scope);


--
-- Name: Entity_nameAr_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "Entity_nameAr_key" ON public."Entity" USING btree ("nameAr");


--
-- Name: Feedback_status_createdAt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "Feedback_status_createdAt_idx" ON public."Feedback" USING btree (status, "createdAt");


--
-- Name: InboundEmail_messageId_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "InboundEmail_messageId_key" ON public."InboundEmail" USING btree ("messageId");


--
-- Name: InboundEmail_status_createdAt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "InboundEmail_status_createdAt_idx" ON public."InboundEmail" USING btree (status, "createdAt");


--
-- Name: MailboxRole_address_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "MailboxRole_address_key" ON public."MailboxRole" USING btree (address);


--
-- Name: OrgUnit_code_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "OrgUnit_code_key" ON public."OrgUnit" USING btree (code);


--
-- Name: OrgUnit_nameAr_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "OrgUnit_nameAr_key" ON public."OrgUnit" USING btree ("nameAr");


--
-- Name: ProjectEvent_projectId_createdAt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "ProjectEvent_projectId_createdAt_idx" ON public."ProjectEvent" USING btree ("projectId", "createdAt");


--
-- Name: ProjectType_code_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "ProjectType_code_key" ON public."ProjectType" USING btree (code);


--
-- Name: ProjectType_nameAr_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "ProjectType_nameAr_key" ON public."ProjectType" USING btree ("nameAr");


--
-- Name: ProjectType_refPrefix_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "ProjectType_refPrefix_key" ON public."ProjectType" USING btree ("refPrefix");


--
-- Name: Project_entityId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "Project_entityId_idx" ON public."Project" USING btree ("entityId");


--
-- Name: Project_orgUnitId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "Project_orgUnitId_idx" ON public."Project" USING btree ("orgUnitId");


--
-- Name: Project_ref_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "Project_ref_key" ON public."Project" USING btree (ref);


--
-- Name: Project_statusId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "Project_statusId_idx" ON public."Project" USING btree ("statusId");


--
-- Name: Project_typeId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "Project_typeId_idx" ON public."Project" USING btree ("typeId");


--
-- Name: Round_projectId_number_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "Round_projectId_number_key" ON public."Round" USING btree ("projectId", number);


--
-- Name: Sector_nameAr_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "Sector_nameAr_key" ON public."Sector" USING btree ("nameAr");


--
-- Name: SlaRule_orgUnitId_nature_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "SlaRule_orgUnitId_nature_key" ON public."SlaRule" USING btree ("orgUnitId", nature);


--
-- Name: Status_code_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "Status_code_key" ON public."Status" USING btree (code);


--
-- Name: Status_nameAr_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "Status_nameAr_key" ON public."Status" USING btree ("nameAr");


--
-- Name: TeamMember_email_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "TeamMember_email_key" ON public."TeamMember" USING btree (email);


--
-- Name: TeamMember_nameAr_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "TeamMember_nameAr_key" ON public."TeamMember" USING btree ("nameAr");


--
-- Name: TeamMember_userId_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "TeamMember_userId_key" ON public."TeamMember" USING btree ("userId");


--
-- Name: UserPreference_userId_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UserPreference_userId_key" ON public."UserPreference" USING btree ("userId");


--
-- Name: User_email_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "User_email_key" ON public."User" USING btree (email);


--
-- Name: User_entraOid_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "User_entraOid_key" ON public."User" USING btree ("entraOid");


--
-- Name: AuditLog AuditLog_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AuditLog"
    ADD CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: ChatConversation ChatConversation_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ChatConversation"
    ADD CONSTRAINT "ChatConversation_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: ChatMessage ChatMessage_conversationId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ChatMessage"
    ADD CONSTRAINT "ChatMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES public."ChatConversation"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Feedback Feedback_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Feedback"
    ADD CONSTRAINT "Feedback_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: InboundEmail InboundEmail_projectId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."InboundEmail"
    ADD CONSTRAINT "InboundEmail_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES public."Project"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: InboundEmail InboundEmail_reviewedById_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."InboundEmail"
    ADD CONSTRAINT "InboundEmail_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: OrgUnit OrgUnit_leadMemberId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."OrgUnit"
    ADD CONSTRAINT "OrgUnit_leadMemberId_fkey" FOREIGN KEY ("leadMemberId") REFERENCES public."TeamMember"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: OrgUnit OrgUnit_parentId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."OrgUnit"
    ADD CONSTRAINT "OrgUnit_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES public."OrgUnit"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: ProjectAccess ProjectAccess_grantedById_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ProjectAccess"
    ADD CONSTRAINT "ProjectAccess_grantedById_fkey" FOREIGN KEY ("grantedById") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: ProjectAccess ProjectAccess_projectId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ProjectAccess"
    ADD CONSTRAINT "ProjectAccess_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES public."Project"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: ProjectAccess ProjectAccess_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ProjectAccess"
    ADD CONSTRAINT "ProjectAccess_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: ProjectEvent ProjectEvent_actorUserId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ProjectEvent"
    ADD CONSTRAINT "ProjectEvent_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: ProjectEvent ProjectEvent_projectId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ProjectEvent"
    ADD CONSTRAINT "ProjectEvent_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES public."Project"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: ProjectMember ProjectMember_projectId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ProjectMember"
    ADD CONSTRAINT "ProjectMember_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES public."Project"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: ProjectMember ProjectMember_teamMemberId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ProjectMember"
    ADD CONSTRAINT "ProjectMember_teamMemberId_fkey" FOREIGN KEY ("teamMemberId") REFERENCES public."TeamMember"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: Project Project_channelId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Project"
    ADD CONSTRAINT "Project_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES public."Channel"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Project Project_entityId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Project"
    ADD CONSTRAINT "Project_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES public."Entity"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Project Project_orgUnitId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Project"
    ADD CONSTRAINT "Project_orgUnitId_fkey" FOREIGN KEY ("orgUnitId") REFERENCES public."OrgUnit"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Project Project_sectorId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Project"
    ADD CONSTRAINT "Project_sectorId_fkey" FOREIGN KEY ("sectorId") REFERENCES public."Sector"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Project Project_statusId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Project"
    ADD CONSTRAINT "Project_statusId_fkey" FOREIGN KEY ("statusId") REFERENCES public."Status"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: Project Project_typeId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Project"
    ADD CONSTRAINT "Project_typeId_fkey" FOREIGN KEY ("typeId") REFERENCES public."ProjectType"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: Round Round_projectId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Round"
    ADD CONSTRAINT "Round_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES public."Project"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Sector Sector_parentId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Sector"
    ADD CONSTRAINT "Sector_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES public."Sector"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: SlaRule SlaRule_orgUnitId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."SlaRule"
    ADD CONSTRAINT "SlaRule_orgUnitId_fkey" FOREIGN KEY ("orgUnitId") REFERENCES public."OrgUnit"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: TeamMember TeamMember_orgUnitId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TeamMember"
    ADD CONSTRAINT "TeamMember_orgUnitId_fkey" FOREIGN KEY ("orgUnitId") REFERENCES public."OrgUnit"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: TeamMember TeamMember_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TeamMember"
    ADD CONSTRAINT "TeamMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: UserPreference UserPreference_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."UserPreference"
    ADD CONSTRAINT "UserPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--



-- Test mode only: lets the n8n workflow write to the tracker database directly, before the
-- backend API is deployed. Same tables as the backend, so the data stays when the API arrives.
-- The rules follow the backend's /api/agent/email-updates (simplified); once the API runs,
-- switch to n8n/mailbox-ingestion.workflow.json and drop these functions:
--   DROP FUNCTION tracker_review_email(int, text, jsonb, boolean, text); DROP FUNCTION tracker_ingest_email(jsonb, numeric);
--   DROP FUNCTION tracker_apply_extraction(int, jsonb, numeric, boolean, boolean, text); DROP FUNCTION tracker_agent_context();

-- A file whose name arrived as «????» is named after its own title (same rule as fileTitle in n8n/mailbox/lib.js):
-- the first line near the top that names a kind of document, else its first Arabic line.
CREATE OR REPLACE FUNCTION tracker_file_title(t text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  WITH l AS (SELECT btrim(regexp_replace(x, '\s+', ' ', 'g')) AS s, n FROM regexp_split_to_table(COALESCE(t, ''), '\n') WITH ORDINALITY AS r(x, n)),
       top AS (SELECT s, n FROM l WHERE length(s) BETWEEN 6 AND 160 AND s ~ '[ء-ي]' AND s !~ '^\[(صفحة|شريحة)' ORDER BY n LIMIT 40)
  SELECT NULLIF(CASE WHEN length(v) > 100 THEN left(v, 99) || '…' ELSE v END, '')
    FROM (SELECT COALESCE((SELECT s FROM top WHERE s ~ '(مشروع|قرار|قانون|لائحة|سياسة|دليل|مذكرة|محضر|نظام|اتفاقية|تعميم|مرسوم|إطار|خطة|تقرير)' ORDER BY n LIMIT 1),
                          (SELECT s FROM top ORDER BY n LIMIT 1)) AS v) z;
$$;

-- Text whose letters were lost on the way (some mail clients send Arabic subjects and file names as «????»):
-- at least a third of its characters, after «FW:» / «RE:», are question marks.
CREATE OR REPLACE FUNCTION tracker_unreadable(t text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT q > 0 AND q * 3 >= GREATEST(n, 1)
  FROM (SELECT length(regexp_replace(b, '[^?]', '', 'g')) AS q, length(regexp_replace(b, '\s', '', 'g')) AS n
        FROM (SELECT regexp_replace(COALESCE(t, ''), '^\s*((fwd?|re|aw|wg|رد|إعادة توجيه)\s*[:：]\s*)+', '', 'i') AS b) x) y
$$;
-- A subject people can read: the email's own; else the newest readable subject in its chain (the forwarded messages'
-- «Subject:» lines usually kept their letters); else the title the model read from the email; else the subject as it came.
CREATE OR REPLACE FUNCTION tracker_readable_subject(p_subject text, p_chain jsonb, p_extraction jsonb) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN NOT tracker_unreadable(p_subject) THEN p_subject ELSE COALESCE(
    (SELECT btrim(c->>'subject') FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_chain) = 'array' THEN p_chain ELSE '[]'::jsonb END) WITH ORDINALITY x(c, i)
      WHERE NULLIF(btrim(c->>'subject'), '') IS NOT NULL AND NOT tracker_unreadable(c->>'subject') ORDER BY i DESC LIMIT 1),
    CASE WHEN NOT tracker_unreadable(p_extraction->'project'->>'title') THEN NULLIF(btrim(p_extraction->'project'->>'title'), '') END,
    p_subject) END
$$;

-- Lists the model needs to classify and match an email, the wording rules and the known mailboxes.
CREATE OR REPLACE FUNCTION tracker_agent_context() RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object(
    'types', (SELECT jsonb_agg(jsonb_build_object('code', code, 'nameAr', "nameAr") ORDER BY "sortOrder") FROM "ProjectType"),
    'statuses', (SELECT jsonb_agg(jsonb_build_object('code', code, 'nameAr', "nameAr") ORDER BY "sortOrder") FROM "Status"),
    'entities', (SELECT jsonb_agg("nameAr" ORDER BY "nameAr") FROM "Entity" WHERE active),
    'channels', (SELECT jsonb_agg("nameAr") FROM "Channel" WHERE active),
    'departments', (SELECT jsonb_agg(jsonb_build_object('code', u.code, 'nameAr', u."nameAr", 'sector', CASE WHEN u.level = 'DEPARTMENT' THEN pu."nameAr" END) ORDER BY u."sortOrder")
                    FROM "OrgUnit" u LEFT JOIN "OrgUnit" pu ON pu.id = u."parentId" WHERE u.active AND u.level <> 'GENERAL'),
    'projects', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('ref', p.ref, 'title', p.title, 'type', t.code, 'entity', e."nameAr", 'status', s.code))
      FROM (SELECT * FROM "Project" ORDER BY "updatedAt" DESC LIMIT 400) p
      JOIN "ProjectType" t ON t.id = p."typeId"
      JOIN "Status" s ON s.id = p."statusId"
      LEFT JOIN "Entity" e ON e.id = p."entityId"
      WHERE s.holder <> 'CLOSED' OR p."updatedAt" > now() - interval '90 days'), '[]'::jsonb),
    'rules', COALESCE((SELECT jsonb_agg(jsonb_build_object('phrase', phrase, 'target', target, 'value', value, 'weight', weight, 'scope', scope))
                       FROM "ClassificationRule" WHERE active), '[]'::jsonb),
    'mailboxRoles', COALESCE((SELECT jsonb_agg(jsonb_build_object('address', lower(address), 'names', to_jsonb(names), 'role', role, 'typeCode', "typeCode"))
                              FROM "MailboxRole" WHERE active), '[]'::jsonb),
    -- The legal affairs' own people: an email to them is not «outside the legal affairs» (the «منجز» rule).
    'teamEmails', COALESCE((SELECT jsonb_agg(DISTINCT lower(email)) FROM "TeamMember" WHERE email IS NOT NULL), '[]'::jsonb)
  );
$$;

-- The rounds an extraction proposes, oldest first: [{receivedAt, repliedAt}] (dates as text, checked by the caller).
-- From the email chain when the mailbox workflow found them (update.rounds); a reviewer's corrected dates win for
-- the first receipt and the last reply. Otherwise one round from update.receivedAt / update.repliedAt.
CREATE OR REPLACE FUNCTION tracker_rounds_of(x jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  r jsonb := CASE WHEN jsonb_typeof(x->'update'->'rounds') = 'array' THEN x->'update'->'rounds' ELSE '[]'::jsonb END;
  rec text := NULLIF(x->'update'->>'receivedAt', '');
  rep text := NULLIF(x->'update'->>'repliedAt', '');
  n int;
BEGIN
  n := jsonb_array_length(r);
  IF n = 0 THEN
    IF rec IS NULL AND rep IS NULL THEN RETURN '[]'::jsonb; END IF;
    RETURN jsonb_build_array(jsonb_build_object('receivedAt', rec, 'repliedAt', rep));
  END IF;
  IF rec IS NOT NULL THEN r := jsonb_set(r, '{0,receivedAt}', to_jsonb(rec)); END IF;
  IF rep IS DISTINCT FROM NULLIF(r->(n - 1)->>'repliedAt', '') THEN
    r := jsonb_set(r, ARRAY[(n - 1)::text, 'repliedAt'], COALESCE(to_jsonb(rep), 'null'::jsonb));
  END IF;
  RETURN r;
END;
$$;

-- Adds a project's rounds from an email without duplicating the ones already recorded: the same receipt date is
-- the same round (its reply is filled in if missing); a receipt while a round is still open is a follow-up of
-- that round. A round with only a reply closes the open round. Rounds are then numbered by receipt date.
CREATE OR REPLACE FUNCTION tracker_merge_rounds(p_project_id int, p_rounds jsonb, p_source "EventSource", p_actor int, p_email_id int) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  r jsonb; rec date; rep date; v "Round"%ROWTYPE; v_n int;
BEGIN
  FOR r IN SELECT * FROM jsonb_array_elements(p_rounds) LOOP
    rec := NULLIF(r->>'receivedAt', '')::date;
    rep := NULLIF(r->>'repliedAt', '')::date;
    v := NULL;
    IF rec IS NULL THEN
      SELECT * INTO v FROM "Round" WHERE "projectId" = p_project_id AND "repliedAt" IS NULL AND "receivedAt" <= rep ORDER BY "receivedAt" DESC LIMIT 1;
    ELSE
      SELECT * INTO v FROM "Round" WHERE "projectId" = p_project_id AND "receivedAt" = rec;
      IF NOT FOUND THEN
        SELECT * INTO v FROM "Round" WHERE "projectId" = p_project_id AND "receivedAt" < rec AND ("repliedAt" IS NULL OR "repliedAt" > rec)
        ORDER BY "receivedAt" DESC LIMIT 1;
      END IF;
    END IF;
    IF v.id IS NOT NULL THEN
      IF rep IS NOT NULL AND v."repliedAt" IS NULL AND rep >= v."receivedAt" THEN
        UPDATE "Round" SET "repliedAt" = rep WHERE id = v.id;
        INSERT INTO "ProjectEvent" ("projectId", kind, text, data, source, "actorUserId", "emailId")
        VALUES (p_project_id, 'ROUND_REPLIED', format('تم الرد على الجولة %s بتاريخ %s', v.number, rep),
                jsonb_build_object('number', v.number, 'repliedAt', rep), p_source, p_actor, p_email_id);
      END IF;
    ELSIF rec IS NOT NULL THEN
      SELECT COALESCE(max(number), 0) + 1 INTO v_n FROM "Round" WHERE "projectId" = p_project_id;
      INSERT INTO "Round" ("projectId", number, "receivedAt", "repliedAt") VALUES (p_project_id, v_n, rec, CASE WHEN rep >= rec THEN rep END);
      INSERT INTO "ProjectEvent" ("projectId", kind, text, data, source, "actorUserId", "emailId")
      VALUES (p_project_id, 'ROUND_OPENED', format('ورد المشروع (الجولة %s) بتاريخ %s', v_n, rec) || CASE WHEN rep >= rec THEN format('، ورُدّ عليه بتاريخ %s', rep) ELSE '' END,
              jsonb_build_object('number', v_n, 'receivedAt', rec, 'repliedAt', CASE WHEN rep >= rec THEN rep END), p_source, p_actor, p_email_id);
    END IF;
  END LOOP;
  -- Number the rounds in date order (an earlier round may arrive in a later email).
  UPDATE "Round" SET number = -number WHERE "projectId" = p_project_id;
  UPDATE "Round" x SET number = o.k FROM (SELECT id, row_number() OVER (ORDER BY "receivedAt", id) AS k FROM "Round" WHERE "projectId" = p_project_id) o WHERE x.id = o.id;
  UPDATE "Project" SET "firstReceivedAt" = (SELECT min("receivedAt") FROM "Round" WHERE "projectId" = p_project_id) WHERE id = p_project_id
    AND EXISTS (SELECT 1 FROM "Round" WHERE "projectId" = p_project_id);
END;
$$;

-- Checks an extraction and, when it fits, creates or updates the project. Used by the mailbox
-- (p_review = false: low confidence, an incomplete read, a doubtful classification or completion and possible
-- confidentiality hold the email for review) and by the review screen (p_review = true: the reviewer's corrected
-- extraction is applied as they confirmed it).
CREATE OR REPLACE FUNCTION tracker_apply_extraction(p_email_id int, x jsonb, auto_apply numeric, p_review boolean,
                                                    p_confidential boolean DEFAULT false, p_reviewer text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  v_email_id int := p_email_id;
  intent text := CASE WHEN jsonb_typeof(x) = 'object' THEN x->>'intent' END;
  conf numeric := CASE WHEN jsonb_typeof(x->'confidence') = 'number' THEN (x->>'confidence')::numeric ELSE 0 END;
  pr jsonb := COALESCE(x->'project', '{}');
  up jsonb := COALESCE(x->'update', '{}');
  v_rounds jsonb := tracker_rounds_of(x);
  v_email "InboundEmail"%ROWTYPE;
  email_day date;
  today date := (now() AT TIME ZONE 'Asia/Dubai')::date;
  reasons text[] := '{}';
  v_agent int; v_actor int; v_source "EventSource"; v_type "ProjectType"%ROWTYPE; v_status_id int; v_status_name text; v_status_holder text;
  v_entity int; v_channel int; v_project "Project"%ROWTYPE; v_ref text; v_n int; r jsonb; d date; v_first date;
  v_old_status text; v_unit "OrgUnit"%ROWTYPE; v_old_unit text; v_refresh boolean := false; v_changes text[] := '{}';
BEGIN
  SELECT * INTO v_email FROM "InboundEmail" WHERE id = p_email_id;
  email_day := (v_email."receivedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Dubai')::date;
  IF intent IS NULL OR intent NOT IN ('new_project', 'update_project') THEN
    RETURN jsonb_build_object('id', v_email_id, 'status', 'INVALID', 'reason', 'نوع الطلب غير معروف');
  END IF;
  -- Check everything before changing anything.
  -- Dates must be YYYY-MM-DD; anything else (e.g. 05/11/2026, which is ambiguous) goes to review.
  FOR r IN SELECT * FROM jsonb_array_elements(v_rounds) LOOP
    FOREACH v_ref IN ARRAY ARRAY[r->>'receivedAt', r->>'repliedAt'] LOOP
      CONTINUE WHEN NULLIF(v_ref, '') IS NULL;
      d := NULL;
      IF v_ref ~ '^\d{4}-\d{2}-\d{2}$' THEN BEGIN d := v_ref::date; EXCEPTION WHEN others THEN d := NULL; END; END IF;
      IF d IS NULL THEN reasons := reasons || ('تاريخ غير صالح: ' || v_ref);
      ELSIF d > today THEN reasons := reasons || ('تاريخ في المستقبل: ' || v_ref); END IF;
    END LOOP;
    IF r->>'receivedAt' ~ '^\d{4}-\d{2}-\d{2}$' AND r->>'repliedAt' ~ '^\d{4}-\d{2}-\d{2}$' AND r->>'repliedAt' < r->>'receivedAt' THEN
      reasons := reasons || format('تاريخ الرد %s قبل تاريخ الورود %s', r->>'repliedAt', r->>'receivedAt');
    END IF;
  END LOOP;
  v_ref := NULL;
  IF NULLIF(up->>'statusCode', '') IS NOT NULL THEN
    SELECT id, "nameAr", holder::text INTO v_status_id, v_status_name, v_status_holder FROM "Status" WHERE code = up->>'statusCode';
    IF NOT FOUND THEN reasons := reasons || ('حالة غير معروفة: ' || (up->>'statusCode')); END IF;
  END IF;
  IF NULLIF(pr->>'departmentCode', '') IS NOT NULL THEN
    SELECT * INTO v_unit FROM "OrgUnit" WHERE code = pr->>'departmentCode' AND active;
    IF NOT FOUND THEN reasons := reasons || ('إدارة غير معروفة: ' || (pr->>'departmentCode')); END IF;
  END IF;
  IF NOT p_review THEN
    IF conf < auto_apply THEN reasons := reasons || format('ثقة النموذج %s أقل من %s', conf, auto_apply); END IF;
    -- The email (its body and every message of the chain) must have been read in full.
    IF v_email."readCheck"->>'emailComplete' = 'false' AND COALESCE(v_email."readCheck"->>'hold', 'true') <> 'false' THEN
      reasons := reasons || ('لم تُقرأ الرسالة كاملة: ' || COALESCE((SELECT string_agg(i, '؛ ') FROM jsonb_array_elements_text(v_email."readCheck"->'issues') i), 'سبب غير معروف'));
    END IF;
    -- «منجز»: only when Legal Operations or the DG office emailed the requesting entity or someone outside the legal affairs.
    IF v_status_holder = 'CLOSED' AND COALESCE(x->'completion'->>'verified', 'false') <> 'true' THEN
      reasons := reasons || format('تغيير الحالة إلى «%s» يحتاج تأكيداً: %s', v_status_name,
        CASE WHEN x->'completion'->'reopened' IS NOT NULL THEN format('ورد طلب جديد بتاريخ %s بعد بريد الإنجاز', x->'completion'->'reopened'->>'date')
             WHEN x->'completion'->'outgoingNotFinal' IS NOT NULL THEN 'صدر بريد إلى خارج الشؤون القانونية لكنه لا يفيد الإنجاز (استيضاح أو طلب معلومات أو رد مرحلي)'
             ELSE 'لم يصدر بريد من العمليات القانونية أو مكتب المدير العام إلى الجهة الطالبة أو إلى خارج الشؤون القانونية يفيد إنجاز العمل' END);
    END IF;
    IF jsonb_typeof(x->'checks'->'typeConflict') = 'object' THEN
      reasons := reasons || format('النوع المقترح يخالف مؤشرات النص (%s): %s', COALESCE((SELECT "nameAr" FROM "ProjectType" WHERE code = x->'checks'->'typeConflict'->>'signal'), x->'checks'->'typeConflict'->>'signal'),
                                   (SELECT string_agg(e, '، ') FROM jsonb_array_elements_text(x->'checks'->'typeConflict'->'evidence') e));
    END IF;
    IF jsonb_typeof(x->'checks'->'natureConflict') = 'object' THEN
      reasons := reasons || format('الطابع المقترح يخالف مؤشرات النص (%s): %s', CASE x->'checks'->'natureConflict'->>'signal' WHEN 'LEGISLATIVE' THEN 'تشريعي' ELSE 'غير تشريعي' END,
                                   (SELECT string_agg(e, '، ') FROM jsonb_array_elements_text(x->'checks'->'natureConflict'->'evidence') e));
    END IF;
    IF jsonb_typeof(x->'undatedMessages') = 'array' AND jsonb_array_length(x->'undatedMessages') > 0 THEN
      reasons := reasons || ('تعذّرت قراءة تاريخ الرسالة رقم ' || (SELECT string_agg(e, '، ') FROM jsonb_array_elements_text(x->'undatedMessages') e) || ' في السلسلة');
    END IF;
  END IF;

  IF intent = 'new_project' THEN
    IF NULLIF(pr->>'title', '') IS NULL THEN reasons := reasons || 'لا يوجد عنوان للمشروع'::text; END IF;
    SELECT * INTO v_type FROM "ProjectType" WHERE code = pr->>'typeCode';
    IF NOT FOUND THEN reasons := reasons || ('نوع المشروع غير معروف: ' || COALESCE(pr->>'typeCode', '—')); END IF;
    IF NULLIF(pr->>'entityName', '') IS NOT NULL THEN
      SELECT id INTO v_entity FROM "Entity" WHERE "nameAr" = btrim(regexp_replace(pr->>'entityName', '\s+', ' ', 'g'));
      IF NOT FOUND THEN reasons := reasons || ('الجهة غير موجودة في القائمة: ' || (pr->>'entityName')); END IF;
    END IF;
    IF NOT p_review AND x->'confidentialHint' = 'true'::jsonb THEN reasons := reasons || 'قد يكون المشروع سرياً؛ يلزم تحديد قائمة الاطلاع'::text; END IF;
    -- A new project needs the date it was first received; it is never filled in silently with the email's date.
    IF NOT p_review AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_rounds) e WHERE NULLIF(e->>'receivedAt', '') IS NOT NULL) THEN
      reasons := reasons || 'لم يُعثر على تاريخ الورود في الرسالة؛ يُرجى إدخاله'::text;
    END IF;
  ELSE
    SELECT * INTO v_project FROM "Project" WHERE ref = x->>'matchRef';
    IF NOT FOUND THEN reasons := reasons || ('المرجع غير موجود: ' || COALESCE(x->>'matchRef', '—')); END IF;
    -- A full re-read of the email that created the project may correct its details too.
    v_refresh := x->>'refresh' = 'true' AND v_project.id IS NOT NULL
      AND EXISTS (SELECT 1 FROM "ProjectEvent" WHERE "projectId" = v_project.id AND kind = 'CREATED' AND "emailId" = v_email_id);
    IF v_refresh AND NULLIF(pr->>'typeCode', '') IS NOT NULL THEN
      SELECT * INTO v_type FROM "ProjectType" WHERE code = pr->>'typeCode';
      IF NOT FOUND THEN reasons := reasons || ('نوع المشروع غير معروف: ' || (pr->>'typeCode')); END IF;
    END IF;
    IF v_refresh AND NULLIF(pr->>'entityName', '') IS NOT NULL THEN
      SELECT id INTO v_entity FROM "Entity" WHERE "nameAr" = btrim(regexp_replace(pr->>'entityName', '\s+', ' ', 'g'));
      IF NOT FOUND THEN reasons := reasons || ('الجهة غير موجودة في القائمة: ' || (pr->>'entityName')); END IF;
    END IF;
  END IF;

  IF array_length(reasons, 1) > 0 THEN
    IF p_review THEN
      -- A reviewer's correction that still does not fit changes nothing; the reasons are shown to them.
      RETURN jsonb_build_object('id', v_email_id, 'status', 'INVALID', 'reason', array_to_string(reasons, ' · '));
    END IF;
    UPDATE "InboundEmail" SET status = 'PENDING_REVIEW', reason = array_to_string(reasons, ' · '), "projectId" = COALESCE(v_project.id, "projectId") WHERE id = v_email_id;
    RETURN jsonb_build_object('id', v_email_id, 'status', 'PENDING_REVIEW', 'reason', array_to_string(reasons, ' · '));
  END IF;

  SELECT id INTO v_agent FROM "User" WHERE email = 'agent@system.local';
  -- Changes approved on the review screen are the reviewer's, not the agent's.
  v_source := CASE WHEN p_review THEN 'USER' ELSE 'AGENT' END::"EventSource";
  v_actor := CASE WHEN p_review THEN NULL ELSE v_agent END;
  SELECT min(NULLIF(e->>'receivedAt', '')::date) INTO v_first FROM jsonb_array_elements(v_rounds) e;

  IF intent = 'new_project' THEN
    SELECT id INTO v_channel FROM "Channel" WHERE "nameAr" = COALESCE(pr->>'channelName', 'البريد الإلكتروني');
    IF NOT FOUND THEN SELECT id INTO v_channel FROM "Channel" WHERE "nameAr" = 'البريد الإلكتروني'; END IF;
    -- Only a reviewer can leave the date out; the email's date is then used and said so in the log.
    IF v_first IS NULL THEN v_first := email_day; v_rounds := jsonb_build_array(jsonb_build_object('receivedAt', email_day, 'repliedAt', up->>'repliedAt')); END IF;
    INSERT INTO "RefCounter" (prefix, year, last) VALUES (v_type."refPrefix", extract(year FROM v_first)::int, 1)
      ON CONFLICT (prefix, year) DO UPDATE SET last = "RefCounter".last + 1 RETURNING last INTO v_n;
    v_ref := format('%s-%s-%s', v_type."refPrefix", extract(year FROM v_first)::int, lpad(v_n::text, 4, '0'));
    INSERT INTO "Project" (ref, title, "typeId", "statusId", "entityId", "channelId", "orgUnitId", nature, "firstReceivedAt", "lastAction", confidential, "updatedAt")
    VALUES (v_ref, CASE WHEN tracker_unreadable(pr->>'title') THEN tracker_readable_subject(v_email.subject, v_email.chain, NULL) ELSE btrim(pr->>'title') END, v_type.id, COALESCE(v_status_id, (SELECT id FROM "Status" WHERE code = 'UNDER_STUDY')),
            v_entity, v_channel, v_unit.id, CASE WHEN pr->>'nature' IN ('LEGISLATIVE', 'NON_LEGISLATIVE') THEN (pr->>'nature')::"Nature" END,
            v_first, NULLIF(up->>'action', ''), p_review AND p_confidential, now())
    RETURNING * INTO v_project;
    INSERT INTO "ProjectEvent" ("projectId", kind, text, data, source, "actorUserId", "emailId")
    VALUES (v_project.id, 'CREATED', 'أُنشئ المشروع ' || v_ref || COALESCE(' وأُسند إلى ' || v_unit."nameAr", ''),
            jsonb_build_object('typeReason', pr->>'typeReason', 'natureReason', pr->>'natureReason', 'datesFrom', up->>'datesFrom'), v_source, v_actor, v_email_id);
    PERFORM tracker_merge_rounds(v_project.id, v_rounds, v_source, v_actor, v_email_id);
  ELSE
    PERFORM tracker_merge_rounds(v_project.id, v_rounds, v_source, v_actor, v_email_id);
    IF v_status_id IS NOT NULL AND v_status_id <> v_project."statusId" THEN
      SELECT "nameAr" INTO v_old_status FROM "Status" WHERE id = v_project."statusId";
      INSERT INTO "ProjectEvent" ("projectId", kind, text, data, source, "actorUserId", "emailId")
      VALUES (v_project.id, 'STATUS_CHANGED', format('تغيّرت الحالة من «%s» إلى «%s»', v_old_status, v_status_name)
                || CASE WHEN x->'completion'->>'verified' = 'true' THEN format(' (صدر بريد من %s إلى %s بتاريخ %s)', x->'completion'->>'from', x->'completion'->>'to', x->'completion'->>'date') ELSE '' END,
              jsonb_build_object('from', (SELECT code FROM "Status" WHERE id = v_project."statusId"), 'to', up->>'statusCode', 'completion', x->'completion'),
              v_source, v_actor, v_email_id);
    END IF;
    IF v_unit.id IS NOT NULL AND v_unit.id IS DISTINCT FROM v_project."orgUnitId" THEN
      SELECT "nameAr" INTO v_old_unit FROM "OrgUnit" WHERE id = v_project."orgUnitId";
      INSERT INTO "ProjectEvent" ("projectId", kind, text, data, source, "actorUserId", "emailId")
      VALUES (v_project.id, 'TRANSFERRED',
              CASE WHEN v_old_unit IS NULL THEN format('أُسند المشروع إلى «%s»', v_unit."nameAr") ELSE format('أُحيل المشروع من «%s» إلى «%s»', v_old_unit, v_unit."nameAr") END,
              jsonb_build_object('from', (SELECT code FROM "OrgUnit" WHERE id = v_project."orgUnitId"), 'to', v_unit.code), v_source, v_actor, v_email_id);
    END IF;
    IF v_refresh THEN
      -- Details corrected by reading the email again in full (its long PDF), each change logged.
      IF NULLIF(btrim(pr->>'title'), '') IS NOT NULL AND btrim(pr->>'title') <> v_project.title THEN v_changes := v_changes || format('العنوان: «%s» ← «%s»', v_project.title, btrim(pr->>'title')); END IF;
      IF v_type.id IS NOT NULL AND v_type.id <> v_project."typeId" THEN v_changes := v_changes || format('النوع: «%s» ← «%s»', (SELECT "nameAr" FROM "ProjectType" WHERE id = v_project."typeId"), v_type."nameAr"); END IF;
      IF v_entity IS NOT NULL AND v_entity IS DISTINCT FROM v_project."entityId" THEN v_changes := v_changes || format('الجهة: «%s» ← «%s»', COALESCE((SELECT "nameAr" FROM "Entity" WHERE id = v_project."entityId"), '—'), (SELECT "nameAr" FROM "Entity" WHERE id = v_entity)); END IF;
      IF pr->>'nature' IN ('LEGISLATIVE', 'NON_LEGISLATIVE') AND (pr->>'nature') IS DISTINCT FROM v_project.nature::text THEN
        v_changes := v_changes || format('نوع الطلب: %s ← %s', CASE v_project.nature::text WHEN 'LEGISLATIVE' THEN 'تشريعي' WHEN 'NON_LEGISLATIVE' THEN 'غير تشريعي' ELSE '—' END,
                                         CASE pr->>'nature' WHEN 'LEGISLATIVE' THEN 'تشريعي' ELSE 'غير تشريعي' END);
      END IF;
      IF cardinality(v_changes) > 0 THEN
        UPDATE "Project" SET title = COALESCE(NULLIF(btrim(pr->>'title'), ''), title), "typeId" = COALESCE(v_type.id, "typeId"), "entityId" = COALESCE(v_entity, "entityId"),
          nature = CASE WHEN pr->>'nature' IN ('LEGISLATIVE', 'NON_LEGISLATIVE') THEN (pr->>'nature')::"Nature" ELSE nature END
        WHERE id = v_project.id;
        INSERT INTO "ProjectEvent" ("projectId", kind, text, data, source, "actorUserId", "emailId")
        VALUES (v_project.id, 'FIELD_EDITED', 'بعد قراءة المرفق كاملاً: ' || array_to_string(v_changes, ' · '),
                jsonb_build_object('changes', to_jsonb(v_changes), 'typeReason', pr->>'typeReason', 'natureReason', pr->>'natureReason'), v_source, v_actor, v_email_id);
      END IF;
    END IF;
    -- A request kind read later fills one that was not known; a different one is left to a person (or a full re-read).
    UPDATE "Project" SET "statusId" = COALESCE(v_status_id, "statusId"), "orgUnitId" = COALESCE(v_unit.id, "orgUnitId"), "lastAction" = COALESCE(NULLIF(up->>'action', ''), "lastAction"),
      nature = COALESCE(nature, CASE WHEN pr->>'nature' IN ('LEGISLATIVE', 'NON_LEGISLATIVE') THEN (pr->>'nature')::"Nature" END),
      "updatedAt" = now()
    WHERE id = v_project.id;
    v_ref := v_project.ref;
  END IF;

  IF NULLIF(up->>'action', '') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "ProjectEvent" WHERE "projectId" = v_project.id AND kind = 'ACTION' AND text = up->>'action') THEN
    INSERT INTO "ProjectEvent" ("projectId", kind, text, source, "actorUserId", "emailId")
    VALUES (v_project.id, 'ACTION', up->>'action', v_source, v_actor, v_email_id);
  END IF;
  UPDATE "InboundEmail" SET status = 'APPLIED', "projectId" = v_project.id, "finalExtraction" = x,
    reason = CASE WHEN p_review THEN COALESCE('اعتمدها ' || NULLIF(p_reviewer, ''), 'اعتُمدت من المراجعة') ELSE x->>'reason' END,
    edited = p_review AND x IS DISTINCT FROM extraction, "reviewedAt" = CASE WHEN p_review THEN now() END
  WHERE id = v_email_id;
  -- Who works on what (x.assignees), team members on the email or named in it; otherwise the department head.
  PERFORM tracker_auto_assign(v_project.id, v_email_id, v_source, v_actor);
  RETURN jsonb_build_object('id', v_email_id, 'status', 'APPLIED', 'projectRef', v_ref);
END;
$$;

-- Records one email (once per message id) and applies the model's extraction when it is confident, complete
-- and fully read; otherwise leaves it PENDING_REVIEW with the reasons. payload.fullRead = true is the same email
-- read again with its long PDF in full (asked for from the dashboard): the row is updated and applied again.
CREATE OR REPLACE FUNCTION tracker_ingest_email_core(payload jsonb, auto_apply numeric DEFAULT 0.85) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  em jsonb := payload->'email';
  x jsonb := payload->'extraction';
  intent text := CASE WHEN jsonb_typeof(x) = 'object' THEN x->>'intent' END;
  conf numeric := CASE WHEN jsonb_typeof(x->'confidence') = 'number' THEN (x->>'confidence')::numeric ELSE 0 END;
  v_email_id int; v_old "InboundEmail"%ROWTYPE; v_ref text; v_result jsonb; v_files text; v_reread boolean := false;
  v_read jsonb := CASE WHEN jsonb_typeof(em->'readCheck') = 'object' THEN em->'readCheck' || jsonb_build_object('hold', COALESCE(payload->'holdIncompleteReads', 'true'::jsonb), 'attempts', 1) END;
  v_atts jsonb := (SELECT jsonb_agg(jsonb_build_object('name', left(a->>'name', 500), 'contentType', COALESCE(left(a->>'contentType', 200), ''),
                                               'size', CASE WHEN jsonb_typeof(a->'size') = 'number' THEN (a->>'size')::bigint ELSE 0 END,
                                               'read', a->>'read', 'pages', a->'pages', 'pagesRead', a->'pagesRead', 'chars', a->'chars', 'note', NULLIF(a->>'note', ''), 'title', NULLIF(left(a->>'title', 200), '')))
             FROM jsonb_array_elements(CASE WHEN jsonb_typeof(em->'attachments') = 'array' THEN em->'attachments' ELSE '[]'::jsonb END) a
            WHERE jsonb_typeof(a) = 'object' AND COALESCE(a->>'name', '') <> '');
  v_partial boolean := EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(v_atts, '[]'::jsonb)) a WHERE a->>'read' = 'PARTIAL');
BEGIN
  SELECT * INTO v_old FROM "InboundEmail" WHERE "messageId" = em->>'messageId';
  v_email_id := v_old.id;
  -- An email read before only in part (too long for maxInputChars) and marked unread again in Outlook is read again
  -- the same way as a full PDF read: the email is kept and what was read and proposed is replaced.
  v_reread := FOUND AND COALESCE(payload->>'fullRead', '') <> 'true' AND v_old."readCheck"->>'emailComplete' = 'false'
              AND v_old.status NOT IN ('DISMISSED', 'IGNORED');
  IF v_reread AND v_read IS NOT NULL THEN
    v_read := v_read || jsonb_build_object('attempts', COALESCE((v_old."readCheck"->>'attempts')::int, 1) + 1);
  END IF;
  IF FOUND AND (payload->>'fullRead' = 'true' OR v_reread) THEN
    -- Full read of a long PDF: keep the email, replace what was read and what the model proposed.
    SELECT string_agg(a->>'name', '، ') INTO v_files FROM jsonb_array_elements(COALESCE(v_old.attachments, '[]'::jsonb)) a WHERE a->>'read' = 'PARTIAL';
    UPDATE "InboundEmail" SET "bodyText" = left(em->>'bodyText', 400000), attachments = v_atts, "attachmentText" = left(em->>'attachmentText', 400000),
      chain = CASE WHEN jsonb_typeof(em->'chain') = 'array' THEN em->'chain' END, "readCheck" = v_read,
      model = payload->>'model', extraction = COALESCE(x, extraction), confidence = CASE WHEN x IS NULL THEN confidence ELSE conf END, intent = COALESCE(x->>'intent', "InboundEmail".intent),
      "pdfReview" = CASE WHEN v_reread THEN "InboundEmail"."pdfReview" ELSE 'DONE' END, "pdfReviewAt" = CASE WHEN v_reread THEN "InboundEmail"."pdfReviewAt" ELSE now() END,
      reason = CASE WHEN x IS NULL THEN COALESCE(payload->>'error', 'لا توجد مخرجات من النموذج') ELSE reason END
    WHERE id = v_email_id;
    IF v_old."projectId" IS NOT NULL THEN
      INSERT INTO "ProjectEvent" ("projectId", kind, text, source, "emailId")
      VALUES (v_old."projectId", 'ACTION', CASE WHEN v_reread
                THEN CASE WHEN v_read->>'emailComplete' = 'false' THEN 'أُعيدت قراءة الرسالة، وما زالت أطول من الحد المسموح به' ELSE 'أُعيدت قراءة الرسالة كاملة' END
                ELSE 'قُرئ المرفق كاملاً' || COALESCE(' («' || v_files || '»)', '') END || CASE WHEN x IS NULL THEN '، لكن تعذّرت قراءة إجابة النموذج' ELSE '' END, 'AGENT', v_email_id);
    END IF;
    IF x IS NULL OR intent IS NULL OR intent = 'not_relevant' THEN RETURN jsonb_build_object('id', v_email_id, 'status', 'FULL_READ', 'applied', false); END IF;
    IF v_old.status = 'APPLIED' AND v_old."projectId" IS NOT NULL THEN
      SELECT ref INTO v_ref FROM "Project" WHERE id = v_old."projectId";
      v_result := tracker_apply_extraction(v_email_id, x || jsonb_build_object('intent', 'update_project', 'matchRef', v_ref, 'refresh', true), auto_apply, false);
    ELSIF v_old.status IN ('PENDING_REVIEW', 'FAILED') THEN
      v_result := tracker_apply_extraction(v_email_id, x, auto_apply, false);
    ELSE
      v_result := jsonb_build_object('id', v_email_id, 'status', v_old.status::text);
    END IF;
    RETURN v_result || jsonb_build_object('fullRead', NOT v_reread, 'reread', v_reread);
  END IF;
  IF FOUND THEN
    -- An email whose model answer could not be read is tried again; anything else is kept as it is.
    IF v_old.status = 'FAILED' AND v_old.intent IS NULL AND v_old."projectId" IS NULL AND v_old."reviewedAt" IS NULL THEN
      DELETE FROM "InboundEmail" WHERE id = v_email_id;
    ELSE
      RETURN jsonb_build_object('duplicate', true, 'id', v_email_id);
    END IF;
  END IF;
  -- The same email under a new Outlook id (moved or copied back into the folder): a copy saved earlier that was not
  -- read in full and is still waiting for review is replaced by this one, so its warning does not stay on the project.
  UPDATE "InboundEmail" SET status = 'DISMISSED', reason = 'حلّت محلها نسخة أحدث من الرسالة نفسها قُرئت من جديد'
   WHERE "messageId" <> em->>'messageId' AND "fromAddress" = COALESCE(em->>'from', '') AND subject = COALESCE(em->>'subject', '')
     AND "receivedAt" = (em->>'receivedAt')::timestamptz AND "readCheck"->>'emailComplete' = 'false'
     AND status IN ('PENDING_REVIEW', 'FAILED') AND "reviewedAt" IS NULL;

  INSERT INTO "InboundEmail" ("messageId", "fromAddress", subject, "receivedAt", "bodyText", "webLink", attachments, recipients, model, extraction, confidence, intent, status, reason,
                              chain, "readCheck", "attachmentText", "pdfReview")
  VALUES (em->>'messageId', COALESCE(em->>'from', ''), COALESCE(em->>'subject', ''), (em->>'receivedAt')::timestamptz,
          -- The whole email is kept (no longer cut at 20,000 characters).
          left(em->>'bodyText', 400000),
          -- Attachments stay in Outlook: the link opens the email there; names, sizes and how they were read are kept.
          CASE WHEN em->>'webLink' ~ '^https://' THEN left(em->>'webLink', 2000) END,
          v_atts,
          (SELECT jsonb_agg(jsonb_build_object('address', lower(left(r->>'address', 320)), 'name', left(COALESCE(r->>'name', ''), 200),
                                               'kind', CASE WHEN r->>'kind' = 'cc' THEN 'cc' ELSE 'to' END))
             FROM jsonb_array_elements(CASE WHEN jsonb_typeof(em->'recipients') = 'array' THEN em->'recipients' ELSE '[]'::jsonb END) r
            WHERE jsonb_typeof(r) = 'object' AND COALESCE(r->>'address', '') LIKE '%@%'),
          payload->>'model', x, CASE WHEN x IS NULL THEN NULL ELSE conf END, intent,
          'FAILED', COALESCE(payload->>'error', 'لا توجد مخرجات من النموذج'),
          CASE WHEN jsonb_typeof(em->'chain') = 'array' THEN em->'chain' END, v_read, left(em->>'attachmentText', 400000),
          CASE WHEN v_partial THEN 'PENDING' END)
  RETURNING id INTO v_email_id;
  IF x IS NULL OR intent IS NULL OR intent NOT IN ('new_project', 'update_project', 'not_relevant') THEN
    RETURN jsonb_build_object('id', v_email_id, 'status', 'FAILED');
  END IF;

  IF intent = 'not_relevant' THEN
    UPDATE "InboundEmail" SET status = CASE WHEN conf >= auto_apply THEN 'IGNORED' ELSE 'PENDING_REVIEW' END::"EmailStatus",
      reason = COALESCE(x->>'reason', 'غير متعلق بمشروع') WHERE id = v_email_id;
    RETURN jsonb_build_object('id', v_email_id, 'status', CASE WHEN conf >= auto_apply THEN 'IGNORED' ELSE 'PENDING_REVIEW' END);
  END IF;

  RETURN tracker_apply_extraction(v_email_id, x, auto_apply, false);
END;
$$;

-- Saves one email (tracker_ingest_email_core) and says whether to leave it unread in Outlook so the next run reads it
-- again: an email not read in full for a reason that can pass (answer cut off, text trimmed, end code missing) is read
-- up to readAgainTries times in all (Config, default 3); one too long for maxInputChars is not retried (same result).
CREATE OR REPLACE FUNCTION tracker_ingest_email(payload jsonb, auto_apply numeric DEFAULT 0.85) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE r jsonb := tracker_ingest_email_core(payload, auto_apply); e "InboundEmail"%ROWTYPE;
BEGIN
  SELECT * INTO e FROM "InboundEmail" WHERE "messageId" = payload->'email'->>'messageId';
  RETURN r || jsonb_build_object('readAgain', FOUND AND e."readCheck"->>'emailComplete' = 'false'
    AND COALESCE(e."readCheck"->>'tooLong', 'false') <> 'true'
    AND COALESCE((e."readCheck"->>'attempts')::int, 1) < COALESCE(CASE WHEN payload->>'readAgainTries' ~ '^\d+$' THEN (payload->>'readAgainTries')::int END, 3) AND e.status NOT IN ('DISMISSED', 'IGNORED') AND e."reviewedAt" IS NULL);
END;
$$;

-- The review screen's decision on a held email: 'apply' (with the reviewer's corrections in x), 'dismiss',
-- or 'unhide' (a possibly confidential email the reviewer checked and found not confidential).
CREATE OR REPLACE FUNCTION tracker_review_email(p_email_id int, p_decision text, x jsonb DEFAULT NULL,
                                                p_confidential boolean DEFAULT false, p_reviewer text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  v_status text; v_orig jsonb; k text;
BEGIN
  SELECT status::text, extraction INTO v_status, v_orig FROM "InboundEmail" WHERE id = p_email_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'INVALID', 'reason', 'الرسالة غير موجودة'); END IF;
  IF v_status NOT IN ('PENDING_REVIEW', 'FAILED') THEN
    RETURN jsonb_build_object('id', p_email_id, 'status', 'INVALID', 'reason', 'تمت معالجة هذه الرسالة');
  END IF;
  IF p_decision = 'unhide' THEN
    -- The reviewer checked the email and it is not confidential: show its details for review.
    UPDATE "InboundEmail" SET extraction = jsonb_set(extraction, '{confidentialHint}', 'false'::jsonb),
      reason = NULLIF(btrim(replace(replace(reason, 'قد يكون المشروع سرياً؛ يلزم تحديد قائمة الاطلاع', ''), ' ·  · ', ' · '), ' ·'), '')
    WHERE id = p_email_id AND jsonb_typeof(extraction) = 'object';
    RETURN jsonb_build_object('id', p_email_id, 'status', 'UNHIDDEN');
  END IF;
  IF p_decision = 'dismiss' OR x->>'intent' = 'not_relevant' THEN
    UPDATE "InboundEmail" SET status = 'DISMISSED', "reviewedAt" = now(), "finalExtraction" = x,
      reason = COALESCE('استبعدها ' || NULLIF(p_reviewer, ''), 'استُبعدت من المراجعة') WHERE id = p_email_id;
    RETURN jsonb_build_object('id', p_email_id, 'status', 'DISMISSED');
  END IF;
  -- The review form holds the main fields only: keep what the mailbox found in the chain (rounds, roles,
  -- completion, classification evidence, a full re-read) unless the reviewer changed it.
  IF jsonb_typeof(v_orig) = 'object' AND jsonb_typeof(x) = 'object' THEN
    FOREACH k IN ARRAY ARRAY['messages', 'completion', 'signals', 'refresh'] LOOP
      IF v_orig ? k AND NOT x ? k THEN x := x || jsonb_build_object(k, v_orig->k); END IF;
    END LOOP;
    IF jsonb_typeof(v_orig->'update'->'rounds') = 'array' AND NOT COALESCE(x->'update', '{}'::jsonb) ? 'rounds' THEN
      x := jsonb_set(x, '{update}', COALESCE(x->'update', '{}'::jsonb) || jsonb_build_object('rounds', v_orig->'update'->'rounds'));
    END IF;
    FOREACH k IN ARRAY ARRAY['typeReason', 'natureReason'] LOOP
      IF v_orig->'project' ? k AND jsonb_typeof(x->'project') = 'object' AND NOT x->'project' ? k
         AND (x->'project'->>'typeCode') IS NOT DISTINCT FROM (v_orig->'project'->>'typeCode') THEN
        x := jsonb_set(x, ARRAY['project', k], v_orig->'project'->k);
      END IF;
    END LOOP;
  END IF;
  RETURN tracker_apply_extraction(p_email_id, x, 1, true, p_confidential, p_reviewer);
END;
$$;

-- A person changes a project's status by hand (project page). Logged as STATUS_CHANGED with who and why.
CREATE OR REPLACE FUNCTION tracker_set_project_status(p_project_id int, p_status_code text, p_actor text DEFAULT NULL, p_note text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  v_project "Project"%ROWTYPE; v_new "Status"%ROWTYPE; v_old "Status"%ROWTYPE;
  v_note text := NULLIF(btrim(left(COALESCE(p_note, ''), 500)), '');
BEGIN
  SELECT * INTO v_project FROM "Project" WHERE id = p_project_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'المشروع غير موجود'); END IF;
  SELECT * INTO v_new FROM "Status" WHERE code = p_status_code;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'اختر الحالة'); END IF;
  SELECT * INTO v_old FROM "Status" WHERE id = v_project."statusId";
  IF v_new.id = v_old.id THEN RETURN jsonb_build_object('ok', true, 'changed', false); END IF;
  UPDATE "Project" SET "statusId" = v_new.id, "updatedAt" = now() WHERE id = p_project_id;
  INSERT INTO "ProjectEvent" ("projectId", kind, text, data, source)
  VALUES (p_project_id, 'STATUS_CHANGED',
          format('تغيّرت الحالة يدوياً من «%s» إلى «%s»', v_old."nameAr", v_new."nameAr") || COALESCE(' (' || NULLIF(p_actor, '') || ')', '') || COALESCE(': ' || v_note, ''),
          jsonb_build_object('from', v_old.code, 'to', v_new.code, 'manual', true, 'by', NULLIF(p_actor, ''), 'note', v_note), 'USER');
  RETURN jsonb_build_object('ok', true, 'changed', true, 'status', v_new."nameAr");
END;
$$;

-- Project page «تعديل البيانات»: a person corrects what the agent read (title, type, request kind, entity, external sector,
-- department, first received date). x holds every field of the form; only the ones that differ are changed, and each change
-- is logged as «القيمة السابقة ← الجديدة» with who made it (FIELD_EDITED; a new department is TRANSFERRED, as elsewhere).
-- The reference number does not change with the type. Returns ok/changed or ok=false with the error to show.
CREATE OR REPLACE FUNCTION tracker_set_project_details(p_project_id int, x jsonb, p_actor text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  p "Project"%ROWTYPE; v_type "ProjectType"%ROWTYPE; v_unit "OrgUnit"%ROWTYPE;
  v_title text := NULLIF(btrim(regexp_replace(left(COALESCE(x->>'title', ''), 500), '\s+', ' ', 'g')), '');
  v_entity_name text := NULLIF(btrim(regexp_replace(COALESCE(x->>'entityName', ''), '\s+', ' ', 'g')), '');
  v_nature text := NULLIF(x->>'nature', '');
  v_unit_code text := NULLIF(x->>'departmentCode', '');
  v_sector_txt text := NULLIF(x->>'sectorId', '');
  v_first_txt text := NULLIF(x->>'firstReceivedAt', '');
  v_note text := NULLIF(btrim(left(COALESCE(x->>'note', ''), 300)), '');
  v_entity int; v_sector int; v_first date; v_r1 "Round"%ROWTYPE;
  v_changes text[] := '{}'; v_fields text[] := '{}'; v_old_unit "OrgUnit"%ROWTYPE;
  kind_ar CONSTANT jsonb := '{"LEGISLATIVE": "تشريعي", "NON_LEGISLATIVE": "غير تشريعي"}';
BEGIN
  SELECT * INTO p FROM "Project" WHERE id = p_project_id AND NOT confidential FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'المشروع غير موجود'); END IF;
  -- Check everything first, so a form with one wrong field changes nothing.
  IF v_title IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'الموضوع مطلوب'); END IF;
  SELECT * INTO v_type FROM "ProjectType" WHERE code = x->>'typeCode';
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'اختر نوع المشروع'); END IF;
  IF v_nature IS NOT NULL AND v_nature NOT IN ('LEGISLATIVE', 'NON_LEGISLATIVE') THEN RETURN jsonb_build_object('ok', false, 'error', 'نوع الطلب غير معروف'); END IF;
  IF v_entity_name IS NOT NULL THEN
    SELECT id INTO v_entity FROM "Entity" WHERE "nameAr" = v_entity_name;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'الجهة غير موجودة في القائمة: ' || v_entity_name || '. اخترها من القائمة.'); END IF;
  END IF;
  IF v_sector_txt IS NOT NULL THEN
    SELECT id INTO v_sector FROM "Sector" WHERE id::text = v_sector_txt;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'القطاع غير موجود في القائمة'); END IF;
  END IF;
  IF v_unit_code IS NOT NULL THEN
    SELECT * INTO v_unit FROM "OrgUnit" WHERE code = v_unit_code;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'الإدارة غير معروفة'); END IF;
  END IF;
  IF v_first_txt IS NOT NULL THEN
    IF v_first_txt !~ '^\d{4}-\d{2}-\d{2}$' THEN RETURN jsonb_build_object('ok', false, 'error', 'تاريخ الورود غير صالح'); END IF;
    v_first := v_first_txt::date;
    IF v_first > (now() AT TIME ZONE 'Asia/Dubai')::date THEN RETURN jsonb_build_object('ok', false, 'error', 'تاريخ الورود في المستقبل'); END IF;
    SELECT * INTO v_r1 FROM "Round" WHERE "projectId" = p.id AND number = 1;
    IF v_r1.id IS NOT NULL AND v_r1."repliedAt" IS NOT NULL AND v_first > v_r1."repliedAt" THEN
      RETURN jsonb_build_object('ok', false, 'error', format('تاريخ الورود بعد تاريخ الرد على الجولة الأولى (%s)', v_r1."repliedAt"));
    END IF;
  END IF;

  IF v_title <> p.title THEN v_changes := v_changes || format('الموضوع: «%s» ← «%s»', p.title, v_title); v_fields := v_fields || 'title'::text; END IF;
  IF v_type.id <> p."typeId" THEN
    v_changes := v_changes || format('النوع: «%s» ← «%s»', (SELECT "nameAr" FROM "ProjectType" WHERE id = p."typeId"), v_type."nameAr"); v_fields := v_fields || 'typeId'::text;
  END IF;
  IF v_nature IS DISTINCT FROM p.nature::text THEN
    v_changes := v_changes || format('نوع الطلب: %s ← %s', COALESCE(kind_ar->>p.nature::text, 'غير محدد'), COALESCE(kind_ar->>v_nature, 'غير محدد')); v_fields := v_fields || 'nature'::text;
  END IF;
  IF v_entity IS DISTINCT FROM p."entityId" THEN
    v_changes := v_changes || format('الجهة: «%s» ← «%s»', COALESCE((SELECT "nameAr" FROM "Entity" WHERE id = p."entityId"), '—'), COALESCE(v_entity_name, '—')); v_fields := v_fields || 'entityId'::text;
  END IF;
  IF v_sector IS DISTINCT FROM p."sectorId" THEN
    v_changes := v_changes || format('القطاع: «%s» ← «%s»', COALESCE((SELECT "nameAr" FROM "Sector" WHERE id = p."sectorId"), '—'), COALESCE((SELECT "nameAr" FROM "Sector" WHERE id = v_sector), '—')); v_fields := v_fields || 'sectorId'::text;
  END IF;
  IF v_first IS NOT NULL AND v_first IS DISTINCT FROM p."firstReceivedAt" THEN
    v_changes := v_changes || format('تاريخ الورود أول مرة: %s ← %s', COALESCE(p."firstReceivedAt"::text, '—'), v_first); v_fields := v_fields || 'firstReceivedAt'::text;
  END IF;
  IF cardinality(v_changes) = 0 AND v_unit.id IS NOT DISTINCT FROM p."orgUnitId" THEN RETURN jsonb_build_object('ok', true, 'changed', false, 'details', true); END IF;

  UPDATE "Project" SET title = v_title, "typeId" = v_type.id, nature = v_nature::"Nature", "entityId" = v_entity, "sectorId" = v_sector,
    "firstReceivedAt" = COALESCE(v_first, "firstReceivedAt"), "orgUnitId" = v_unit.id, "updatedAt" = now()
  WHERE id = p.id;
  -- The first round starts on the corrected date, so its response time is counted from it.
  IF 'firstReceivedAt' = ANY (v_fields) AND v_r1.id IS NOT NULL THEN UPDATE "Round" SET "receivedAt" = v_first WHERE id = v_r1.id; END IF;
  IF cardinality(v_changes) > 0 THEN
    INSERT INTO "ProjectEvent" ("projectId", kind, text, data, source)
    VALUES (p.id, 'FIELD_EDITED', 'عُدّلت البيانات يدوياً' || COALESCE(' (' || NULLIF(p_actor, '') || ')', '') || ': ' || array_to_string(v_changes, ' · ') || COALESCE(' · السبب: ' || v_note, ''),
            jsonb_build_object('fields', to_jsonb(v_fields), 'changes', to_jsonb(v_changes), 'manual', true, 'by', NULLIF(p_actor, ''), 'note', v_note), 'USER');
  END IF;
  IF v_unit.id IS DISTINCT FROM p."orgUnitId" THEN
    SELECT * INTO v_old_unit FROM "OrgUnit" WHERE id = p."orgUnitId";
    INSERT INTO "ProjectEvent" ("projectId", kind, text, data, source)
    VALUES (p.id, 'TRANSFERRED',
            CASE WHEN v_unit.id IS NULL THEN format('أُلغي إسناد المشروع إلى «%s»', v_old_unit."nameAr")
                 WHEN v_old_unit.id IS NULL THEN format('أُسند المشروع إلى «%s»', v_unit."nameAr")
                 ELSE format('أُحيل المشروع من «%s» إلى «%s»', v_old_unit."nameAr", v_unit."nameAr") END || COALESCE(' (' || NULLIF(p_actor, '') || ')', ''),
            jsonb_build_object('from', v_old_unit.code, 'to', v_unit.code, 'manual', true, 'by', NULLIF(p_actor, '')), 'USER');
  END IF;
  RETURN jsonb_build_object('ok', true, 'changed', true, 'details', true, 'count', cardinality(v_changes) + CASE WHEN v_unit.id IS DISTINCT FROM p."orgUnitId" THEN 1 ELSE 0 END);
END;
$$;

-- The user's choice on a long PDF that was read only in part: 'read' (read it in full on the next mailbox run),
-- 'dismiss' (the first pages are enough) or 'reopen' (undo a dismissal). Logged on the project when there is one.
CREATE OR REPLACE FUNCTION tracker_pdf_decision(p_email_id int, p_action text, p_actor text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  v "InboundEmail"%ROWTYPE; v_new text; v_text text; v_files text;
BEGIN
  SELECT * INTO v FROM "InboundEmail" WHERE id = p_email_id FOR UPDATE;
  IF NOT FOUND OR v."pdfReview" IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'لا يوجد ملف بانتظار القرار'); END IF;
  IF v."projectId" IS NOT NULL AND EXISTS (SELECT 1 FROM "Project" WHERE id = v."projectId" AND confidential) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'لا يوجد ملف بانتظار القرار');
  END IF;
  v_new := CASE
    WHEN p_action = 'read' AND v."pdfReview" IN ('PENDING', 'DISMISSED') THEN 'REQUESTED'
    WHEN p_action = 'dismiss' AND v."pdfReview" = 'PENDING' THEN 'DISMISSED'
    WHEN p_action = 'reopen' AND v."pdfReview" = 'DISMISSED' THEN 'PENDING' END;
  IF v_new IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'تغيّرت حالة الملف؛ حدّث الصفحة'); END IF;
  UPDATE "InboundEmail" SET "pdfReview" = v_new, "pdfReviewAt" = now(), "pdfReviewBy" = NULLIF(p_actor, '') WHERE id = p_email_id;
  SELECT string_agg(a->>'name', '، ') INTO v_files FROM jsonb_array_elements(COALESCE(v.attachments, '[]'::jsonb)) a WHERE a->>'read' = 'PARTIAL';
  v_text := CASE v_new WHEN 'REQUESTED' THEN 'طُلبت قراءة المرفق كاملاً' WHEN 'DISMISSED' THEN 'اكتُفي بالصفحات الأولى من المرفق' ELSE 'أُعيد المرفق إلى انتظار القرار' END
            || COALESCE(' («' || v_files || '»)', '') || COALESCE(' (' || NULLIF(p_actor, '') || ')', '');
  IF v."projectId" IS NOT NULL THEN
    INSERT INTO "ProjectEvent" ("projectId", kind, text, data, source, "emailId")
    VALUES (v."projectId", 'ACTION', v_text, jsonb_build_object('pdfReview', v_new, 'by', NULLIF(p_actor, '')), 'USER', p_email_id);
  END IF;
  RETURN jsonb_build_object('ok', true, 'pdfReview', v_new);
END;
$$;

-- Emails whose long PDF someone asked to read in full; the mailbox workflow reads them again.
CREATE OR REPLACE FUNCTION tracker_full_read_requests(p_limit int DEFAULT 3) RETURNS TABLE (id int, "messageId" text) LANGUAGE sql STABLE AS $$
  SELECT e.id, e."messageId" FROM "InboundEmail" e WHERE e."pdfReview" = 'REQUESTED' ORDER BY e."pdfReviewAt" LIMIT p_limit;
$$;

-- ── Project team ─────────────────────────────────────────────────────────────────────────────────
-- Arabic text in a comparable form: no diacritics or tatweel, one alef, ة→ه, ى→ي, only letters and digits.
CREATE OR REPLACE FUNCTION tracker_norm_ar(t text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT btrim(regexp_replace(
    translate(regexp_replace(lower(COALESCE(t, '')), '[ً-ْٰـ]', '', 'g'), 'أإآٱةى', 'ااااهي'),
    '[^ء-ي0-9a-z]+', ' ', 'g'))
$$;

-- Adds or edits a team member (p_id NULL = new). p_unit_code = their department (OrgUnit code) or NULL.
-- p_is_dept_lead makes them the head of that department (replacing the previous one); false removes it.
CREATE OR REPLACE FUNCTION tracker_save_team_member(p_id int, p_name text, p_email text, p_unit_code text,
                                                    p_is_dept_lead boolean DEFAULT false, p_active boolean DEFAULT true,
                                                    p_aliases text[] DEFAULT '{}') RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  v_name text := NULLIF(btrim(regexp_replace(COALESCE(p_name, ''), '\s+', ' ', 'g')), '');
  v_email text := NULLIF(lower(btrim(COALESCE(p_email, ''))), '');
  v_aliases text[] := ARRAY(SELECT DISTINCT btrim(a) FROM unnest(COALESCE(p_aliases, '{}')) a WHERE btrim(a) <> '');
  v_unit int; v_id int;
BEGIN
  IF v_name IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'الاسم مطلوب'); END IF;
  IF v_email IS NOT NULL AND v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RETURN jsonb_build_object('ok', false, 'error', 'البريد الإلكتروني غير صالح'); END IF;
  IF v_email IS NOT NULL AND EXISTS (SELECT 1 FROM "MailboxRole" WHERE active AND lower(address) = v_email) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'هذا عنوان بريد مشترك (صندوق بريد إدارة أو العمليات القانونية)، وليس عضواً في الفريق');
  END IF;
  IF NULLIF(p_unit_code, '') IS NOT NULL THEN
    SELECT id INTO v_unit FROM "OrgUnit" WHERE code = p_unit_code AND active;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'الإدارة غير معروفة: ' || p_unit_code); END IF;
  END IF;
  IF p_is_dept_lead AND v_unit IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'اختر الإدارة لتعيين رئيسها'); END IF;
  BEGIN
    IF p_id IS NULL THEN
      INSERT INTO "TeamMember" ("nameAr", email, aliases, "orgUnitId", active) VALUES (v_name, v_email, v_aliases, v_unit, COALESCE(p_active, true))
      RETURNING id INTO v_id;
    ELSE
      UPDATE "TeamMember" SET "nameAr" = v_name, email = v_email, aliases = v_aliases, "orgUnitId" = v_unit, active = COALESCE(p_active, true)
      WHERE id = p_id RETURNING id INTO v_id;
      IF v_id IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'العضو غير موجود'); END IF;
    END IF;
  EXCEPTION WHEN unique_violation THEN
    RETURN jsonb_build_object('ok', false, 'error', 'الاسم أو البريد مستخدم لعضو آخر');
  END;
  -- A member heads at most their own department, and only while active.
  UPDATE "OrgUnit" SET "leadMemberId" = NULL WHERE "leadMemberId" = v_id AND (id IS DISTINCT FROM v_unit OR NOT p_is_dept_lead OR NOT COALESCE(p_active, true));
  IF p_is_dept_lead AND COALESCE(p_active, true) THEN UPDATE "OrgUnit" SET "leadMemberId" = v_id WHERE id = v_unit; END IF;
  -- A member added (or given a new name, alias or address) is put on the projects whose emails show them.
  IF COALESCE(p_active, true) THEN
    RETURN jsonb_build_object('ok', true, 'id', v_id) || jsonb_build_object('projectsAdded', (tracker_reassign_projects(NULL))->'added');
  END IF;
  RETURN jsonb_build_object('ok', true, 'id', v_id);
END;
$$;

-- Adds or edits a shared mailbox («صناديق البريد المشتركة» on the «فريق العمل» page): the legal affairs' own mailboxes
-- (Legal Operations, a department's team mailbox, the DG office). Emails to or from them count as inside the legal
-- affairs (the «منجز» rule); they are never team members. A mailbox is switched off, not deleted, so history stays.
CREATE OR REPLACE FUNCTION tracker_save_mailbox(p_id int, p_address text, p_names text[], p_role text, p_unit_code text,
                                                p_active boolean DEFAULT true, p_note text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  v_address text := NULLIF(lower(btrim(COALESCE(p_address, ''))), '');
  v_names text[] := ARRAY(SELECT DISTINCT btrim(n) FROM unnest(COALESCE(p_names, '{}')) n WHERE btrim(n) <> '');
  v_unit text := NULLIF(btrim(COALESCE(p_unit_code, '')), ''); v_id int;
BEGIN
  IF p_id IS NOT NULL AND v_address IS NULL AND p_role IS NULL THEN
    -- Switch on or off only.
    UPDATE "MailboxRole" SET active = COALESCE(p_active, true) WHERE id = p_id RETURNING id INTO v_id;
    IF v_id IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'صندوق البريد غير موجود'); END IF;
    RETURN jsonb_build_object('ok', true, 'id', v_id, 'active', COALESCE(p_active, true));
  END IF;
  IF v_address IS NULL OR v_address !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RETURN jsonb_build_object('ok', false, 'error', 'أدخل عنوان بريد صالحاً'); END IF;
  IF p_role IS NULL OR p_role NOT IN ('OPERATIONS', 'DEPARTMENT_TEAM', 'DG_OFFICE') THEN RETURN jsonb_build_object('ok', false, 'error', 'اختر نوع صندوق البريد'); END IF;
  IF p_role = 'DEPARTMENT_TEAM' AND v_unit IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'اختر الإدارة التي يتبعها صندوق البريد'); END IF;
  IF v_unit IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "OrgUnit" WHERE code = v_unit AND active) THEN RETURN jsonb_build_object('ok', false, 'error', 'الإدارة غير معروفة'); END IF;
  IF EXISTS (SELECT 1 FROM "TeamMember" WHERE lower(email) = v_address) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'هذا البريد مسجّل لعضو في الفريق؛ صندوق البريد المشترك لا يكون عضواً');
  END IF;
  BEGIN
    IF p_id IS NULL THEN
      INSERT INTO "MailboxRole" (address, names, role, "orgUnitCode", note, active)
      VALUES (v_address, v_names, p_role, CASE WHEN p_role = 'DEPARTMENT_TEAM' THEN v_unit END, NULLIF(btrim(COALESCE(p_note, '')), ''), COALESCE(p_active, true))
      RETURNING id INTO v_id;
    ELSE
      UPDATE "MailboxRole" SET address = v_address, names = v_names, role = p_role, "orgUnitCode" = CASE WHEN p_role = 'DEPARTMENT_TEAM' THEN v_unit END,
        note = COALESCE(NULLIF(btrim(COALESCE(p_note, '')), ''), note), active = COALESCE(p_active, true)
      WHERE id = p_id RETURNING id INTO v_id;
      IF v_id IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'صندوق البريد غير موجود'); END IF;
    END IF;
  EXCEPTION WHEN unique_violation THEN
    RETURN jsonb_build_object('ok', false, 'error', 'هذا العنوان مسجّل مسبقاً');
  END;
  RETURN jsonb_build_object('ok', true, 'id', v_id);
END;
$$;

-- Sets a project's team as chosen by a person: exactly these members, p_lead_id as lead (added if missing).
CREATE OR REPLACE FUNCTION tracker_set_project_team(p_project_id int, p_member_ids int[], p_lead_id int DEFAULT NULL, p_actor text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  v_ids int[] := ARRAY(SELECT DISTINCT unnest(COALESCE(p_member_ids, '{}') || CASE WHEN p_lead_id IS NULL THEN '{}'::int[] ELSE ARRAY[p_lead_id] END));
  v_old int[]; v_old_lead int; v_added int[]; v_removed int[]; v_parts text[] := '{}';
BEGIN
  PERFORM 1 FROM "Project" WHERE id = p_project_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'المشروع غير موجود'); END IF;
  IF EXISTS (SELECT 1 FROM unnest(v_ids) i WHERE NOT EXISTS (SELECT 1 FROM "TeamMember" t WHERE t.id = i AND t.active)) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'عضو غير موجود أو غير نشط');
  END IF;
  SELECT COALESCE(array_agg("teamMemberId"), '{}'), max("teamMemberId") FILTER (WHERE "isLead") INTO v_old, v_old_lead
    FROM "ProjectMember" WHERE "projectId" = p_project_id;
  v_added := ARRAY(SELECT unnest(v_ids) EXCEPT SELECT unnest(v_old));
  v_removed := ARRAY(SELECT unnest(v_old) EXCEPT SELECT unnest(v_ids));
  IF cardinality(v_added) = 0 AND cardinality(v_removed) = 0 AND v_old_lead IS NOT DISTINCT FROM p_lead_id THEN
    RETURN jsonb_build_object('ok', true, 'changed', false);
  END IF;
  DELETE FROM "ProjectMember" WHERE "projectId" = p_project_id AND "teamMemberId" <> ALL (v_ids);
  INSERT INTO "ProjectMember" ("projectId", "teamMemberId", "isLead")
  SELECT p_project_id, i, i = p_lead_id FROM unnest(v_ids) i
  ON CONFLICT ("projectId", "teamMemberId") DO UPDATE SET "isLead" = EXCLUDED."isLead";
  IF cardinality(v_added) > 0 THEN
    v_parts := v_parts || ('أُضيف: ' || (SELECT string_agg("nameAr", '، ' ORDER BY "nameAr") FROM "TeamMember" WHERE id = ANY (v_added)));
  END IF;
  IF cardinality(v_removed) > 0 THEN
    v_parts := v_parts || ('أُزيل: ' || (SELECT string_agg("nameAr", '، ' ORDER BY "nameAr") FROM "TeamMember" WHERE id = ANY (v_removed)));
  END IF;
  IF v_old_lead IS DISTINCT FROM p_lead_id THEN
    v_parts := v_parts || COALESCE('القائد: ' || (SELECT "nameAr" FROM "TeamMember" WHERE id = p_lead_id), 'بلا قائد');
  END IF;
  INSERT INTO "ProjectEvent" ("projectId", kind, text, data, source)
  VALUES (p_project_id, 'TEAM_CHANGED', 'فريق العمل: ' || array_to_string(v_parts, ' · ') || COALESCE(' (' || NULLIF(p_actor, '') || ')', ''),
          jsonb_build_object('added', to_jsonb(v_added), 'removed', to_jsonb(v_removed), 'lead', p_lead_id, 'by', NULLIF(p_actor, '')), 'USER');
  UPDATE "Project" SET "updatedAt" = now() WHERE id = p_project_id;
  RETURN jsonb_build_object('ok', true, 'changed', true, 'added', to_jsonb(v_added), 'removed', to_jsonb(v_removed));
END;
$$;

-- One active team member for a name read from an email: by address, then by name or alias, then by a short
-- form of the name (every word found in order: «سارة الكعبي» for «سارة محمد الكعبي»). NULL when none or several fit.
CREATE OR REPLACE FUNCTION tracker_match_member(p_name text, p_email text) RETURNS int LANGUAGE plpgsql STABLE AS $$
DECLARE
  k text := regexp_replace(tracker_norm_ar(p_name), '^(الاستاذ|الاستاذه|الدكتور|الدكتوره|د|السيد|السيده|المستشار|المستشاره) ', '');
  v_ids int[];
BEGIN
  IF NULLIF(btrim(COALESCE(p_email, '')), '') IS NOT NULL THEN
    SELECT array_agg(id) INTO v_ids FROM "TeamMember" WHERE active AND lower(email) = lower(btrim(p_email));
    IF cardinality(v_ids) = 1 THEN RETURN v_ids[1]; END IF;
  END IF;
  IF length(k) < 3 THEN RETURN NULL; END IF;
  SELECT array_agg(DISTINCT t.id) INTO v_ids FROM "TeamMember" t, unnest(t.aliases || t."nameAr") n WHERE t.active AND tracker_norm_ar(n) = k;
  IF cardinality(v_ids) = 1 THEN RETURN v_ids[1]; END IF;
  IF cardinality(v_ids) > 1 OR position(' ' IN k) = 0 THEN RETURN NULL; END IF;
  SELECT array_agg(DISTINCT t.id) INTO v_ids FROM "TeamMember" t, unnest(t.aliases || t."nameAr") n
   WHERE t.active AND (' ' || tracker_norm_ar(n) || ' ') ~ (' ' || array_to_string(ARRAY(SELECT regexp_replace(w, '([.*+?^$()\[\]{}|\\])', '\\\1', 'g') FROM unnest(string_to_array(k, ' ')) w), ' (\S+ )*') || ' ');
  RETURN CASE WHEN cardinality(v_ids) = 1 THEN v_ids[1] END;
END;
$$;

-- Puts team members on a project from an email: the people the model read as working on it (extraction
-- .assignees, with their task), anyone on the email (from, to, cc) and anyone named in its subject or text.
-- When none of them is a team member and the project has no team yet, the head of the project's department is
-- assigned as lead. Never removes anyone. Everyone the model named, team member or not, is kept on Project.workers.
CREATE OR REPLACE FUNCTION tracker_auto_assign(p_project_id int, p_email_id int, p_source "EventSource" DEFAULT 'AGENT', p_actor int DEFAULT NULL) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  v_email "InboundEmail"%ROWTYPE; v_addresses text[]; v_text text; v_found int[]; v_added int[]; v_dept_lead int; v_why text;
  v_people jsonb := '[]'; v_lead int; a jsonb; v_mid int; v_workers jsonb; v_key text; v_pos int; v_at text;
BEGIN
  SELECT * INTO v_email FROM "InboundEmail" WHERE id = p_email_id;
  IF NOT FOUND THEN RETURN; END IF;
  v_at := to_char(v_email."receivedAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
  -- The people the model read as working on the project.
  FOR a IN SELECT e FROM jsonb_array_elements(CASE WHEN jsonb_typeof(COALESCE(v_email."finalExtraction", v_email.extraction)->'assignees') = 'array'
                                                    THEN COALESCE(v_email."finalExtraction", v_email.extraction)->'assignees' ELSE '[]' END) e
                    WHERE NULLIF(btrim(e->>'name'), '') IS NOT NULL
                      -- a shared mailbox (Legal Operations, a department's mailbox, the DG office) is not a person
                      AND NOT EXISTS (SELECT 1 FROM "MailboxRole" mr WHERE mr.active AND (lower(mr.address) = lower(btrim(COALESCE(e->>'email', '')))
                                      OR EXISTS (SELECT 1 FROM unnest(mr.names || mr.address) n WHERE tracker_norm_ar(n) = tracker_norm_ar(e->>'name'))))
                    LIMIT 10 LOOP
    v_mid := tracker_match_member(a->>'name', a->>'email');
    v_people := v_people || jsonb_build_array(jsonb_build_object('name', btrim(a->>'name'), 'email', NULLIF(lower(btrim(COALESCE(a->>'email', ''))), ''),
      'task', NULLIF(btrim(COALESCE(a->>'task', '')), ''), 'lead', COALESCE((a->>'lead')::boolean, false), 'evidence', NULLIF(btrim(COALESCE(a->>'evidence', '')), ''),
      'memberId', v_mid, 'emailId', p_email_id, 'at', v_at));
  END LOOP;
  v_addresses := ARRAY(SELECT lower(btrim(v_email."fromAddress"))
                       UNION SELECT lower(btrim(r->>'address')) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_email.recipients) = 'array' THEN v_email.recipients ELSE '[]' END) r);
  v_text := ' ' || tracker_norm_ar(v_email.subject || ' ' || COALESCE(v_email."bodyText", '')) || ' ';
  v_found := ARRAY(
    SELECT (w->>'memberId')::int FROM jsonb_array_elements(v_people) w WHERE w->>'memberId' IS NOT NULL
    UNION
    SELECT t.id FROM "TeamMember" t WHERE t.active AND (
      lower(t.email) = ANY (v_addresses)
      OR EXISTS (SELECT 1 FROM unnest(t.aliases || t."nameAr") n
                 WHERE length(tracker_norm_ar(n)) >= 5 AND position(' ' || tracker_norm_ar(n) || ' ' IN v_text) > 0)));
  v_added := ARRAY(SELECT unnest(v_found) EXCEPT SELECT "teamMemberId" FROM "ProjectMember" WHERE "projectId" = p_project_id
                   -- someone a person took off the project by hand is not put back automatically
                   EXCEPT SELECT (r)::int FROM "ProjectEvent" ev, jsonb_array_elements_text(CASE WHEN jsonb_typeof(ev.data->'removed') = 'array' THEN ev.data->'removed' ELSE '[]' END) r
                           WHERE ev."projectId" = p_project_id AND ev.kind = 'TEAM_CHANGED' AND ev.source = 'USER');
  v_why := 'من الرسالة';
  IF cardinality(v_found) = 0 AND NOT EXISTS (SELECT 1 FROM "ProjectMember" WHERE "projectId" = p_project_id) THEN
    SELECT u."leadMemberId" INTO v_dept_lead FROM "Project" p JOIN "OrgUnit" u ON u.id = p."orgUnitId"
      JOIN "TeamMember" t ON t.id = u."leadMemberId" AND t.active WHERE p.id = p_project_id;
    IF v_dept_lead IS NOT NULL THEN v_added := ARRAY[v_dept_lead]; v_why := 'رئيس الإدارة المختصة'; END IF;
  END IF;
  -- The one the email puts in charge leads, unless the project already has a lead.
  IF NOT EXISTS (SELECT 1 FROM "ProjectMember" WHERE "projectId" = p_project_id AND "isLead") THEN
    SELECT (w->>'memberId')::int INTO v_lead FROM jsonb_array_elements(v_people) w WHERE w->>'memberId' IS NOT NULL AND (w->>'lead')::boolean LIMIT 1;
    v_lead := COALESCE(v_lead, v_dept_lead);
  END IF;
  IF cardinality(v_added) > 0 THEN
    INSERT INTO "ProjectMember" ("projectId", "teamMemberId", "isLead")
    SELECT p_project_id, i, COALESCE(i = v_lead, false) FROM unnest(v_added) i
    ON CONFLICT DO NOTHING;
  END IF;
  IF v_lead IS NOT NULL THEN UPDATE "ProjectMember" SET "isLead" = true WHERE "projectId" = p_project_id AND "teamMemberId" = v_lead; END IF;
  -- Tasks: the newest email wins.
  UPDATE "ProjectMember" pm SET task = w->>'task'
    FROM jsonb_array_elements(v_people) w
   WHERE pm."projectId" = p_project_id AND w->>'memberId' IS NOT NULL AND pm."teamMemberId" = (w->>'memberId')::int AND w->>'task' IS NOT NULL;
  IF jsonb_array_length(v_people) > 0 THEN
    SELECT CASE WHEN jsonb_typeof(workers) = 'array' THEN workers ELSE '[]' END INTO v_workers FROM "Project" WHERE id = p_project_id;
    FOR a IN SELECT e FROM jsonb_array_elements(v_people) e LOOP
      v_key := COALESCE('m' || (a->>'memberId'), 'n' || tracker_norm_ar(a->>'name'));
      SELECT o - 1 INTO v_pos FROM jsonb_array_elements(v_workers) WITH ORDINALITY x(w, o)
       WHERE COALESCE('m' || (w->>'memberId'), 'n' || tracker_norm_ar(w->>'name')) = v_key
          OR (w->>'memberId' IS NULL AND tracker_norm_ar(w->>'name') = tracker_norm_ar(a->>'name')) LIMIT 1;
      IF v_pos IS NULL THEN v_workers := v_workers || jsonb_build_array(a);
      ELSIF COALESCE(v_workers->v_pos->>'at', '') <= COALESCE(a->>'at', '') OR (v_workers->v_pos->>'memberId' IS NULL AND a->>'memberId' IS NOT NULL) THEN
        v_workers := jsonb_set(v_workers, ARRAY[v_pos::text], a || jsonb_build_object('task', COALESCE(a->>'task', v_workers->v_pos->>'task'), 'evidence', COALESCE(a->>'evidence', v_workers->v_pos->>'evidence')));
      END IF;
      v_pos := NULL;
    END LOOP;
    UPDATE "Project" SET workers = v_workers WHERE id = p_project_id;
  END IF;
  IF cardinality(v_added) = 0 THEN RETURN; END IF;
  INSERT INTO "ProjectEvent" ("projectId", kind, text, data, source, "actorUserId", "emailId")
  VALUES (p_project_id, 'TEAM_CHANGED',
          format('فريق العمل: أُضيف %s (%s)', (SELECT string_agg("nameAr", '، ' ORDER BY "nameAr") FROM "TeamMember" WHERE id = ANY (v_added)), v_why),
          jsonb_build_object('added', to_jsonb(v_added), 'reason', CASE WHEN v_dept_lead IS NOT NULL THEN 'department_lead' ELSE 'email' END),
          p_source, p_actor, p_email_id);
END;
$$;

-- Runs the team assignment again over the emails already saved, oldest first, so members added to «فريق العمل» after
-- an email was read are put on the projects where they appear (on the email, named in it, or named by the model as
-- working on it), and names kept as «ليس في قائمة الفريق» are linked to them. p_project_id NULL = every project.
-- Never removes anyone, and never puts back someone a person removed by hand. Returns how many members were added.
CREATE OR REPLACE FUNCTION tracker_reassign_projects(p_project_id int DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE r record; v_before int; v_after int;
BEGIN
  SELECT count(*) INTO v_before FROM "ProjectMember" WHERE p_project_id IS NULL OR "projectId" = p_project_id;
  FOR r IN SELECT e.id, e."projectId" FROM "InboundEmail" e JOIN "Project" p ON p.id = e."projectId"
            WHERE e.status = 'APPLIED' AND (p_project_id IS NULL OR e."projectId" = p_project_id)
            ORDER BY e."receivedAt", e.id LOOP
    PERFORM tracker_auto_assign(r."projectId", r.id, 'AGENT', NULL);
  END LOOP;
  SELECT count(*) INTO v_after FROM "ProjectMember" WHERE p_project_id IS NULL OR "projectId" = p_project_id;
  RETURN jsonb_build_object('ok', true, 'added', v_after - v_before);
END;
$$;

-- Response-time target of a project (working days per round), from its department of the legal office and its
-- request kind (LEGISLATIVE = دراسة تشريع, NON_LEGISLATIVE = طلب رأي تشريعي أو تزويد بقوانين أو مستندات). A department
-- without rules uses its sector's, then the general department's. Returns {days, note}: note NO_DEPARTMENT (no
-- department yet), NO_KPI (no target set for the department yet) or NATURE_ASSUMED (kind not set: دراسة تشريع assumed).
CREATE OR REPLACE FUNCTION tracker_sla_target(p_unit int, p_nature "Nature") RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
DECLARE
  v_unit int := p_unit; v_days int; v_depth int := 0;
BEGIN
  IF v_unit IS NULL THEN RETURN jsonb_build_object('days', NULL, 'note', 'NO_DEPARTMENT'); END IF;
  WHILE v_unit IS NOT NULL AND v_depth < 5 LOOP
    IF EXISTS (SELECT 1 FROM "SlaRule" WHERE "orgUnitId" = v_unit) THEN
      IF p_nature IS NOT NULL THEN
        SELECT "workingDays" INTO v_days FROM "SlaRule" WHERE "orgUnitId" = v_unit AND (nature = p_nature OR nature IS NULL) ORDER BY nature NULLS LAST LIMIT 1;
        IF v_days IS NOT NULL THEN RETURN jsonb_build_object('days', v_days, 'note', NULL); END IF;
      ELSE
        SELECT "workingDays" INTO v_days FROM "SlaRule" WHERE "orgUnitId" = v_unit AND nature IS NULL;
        IF v_days IS NOT NULL THEN RETURN jsonb_build_object('days', v_days, 'note', NULL); END IF;
        SELECT "workingDays" INTO v_days FROM "SlaRule" WHERE "orgUnitId" = v_unit AND nature = 'LEGISLATIVE';
        IF v_days IS NOT NULL THEN RETURN jsonb_build_object('days', v_days, 'note', 'NATURE_ASSUMED'); END IF;
      END IF;
    END IF;
    SELECT "parentId" INTO v_unit FROM "OrgUnit" WHERE id = v_unit;
    v_depth := v_depth + 1;
  END LOOP;
  RETURN jsonb_build_object('days', NULL, 'note', 'NO_KPI');
END;
$$;

-- Dashboard chat history («المحادثات»). Each person has their own conversations: owner is the signed-in name
-- (lower case), linked to the tracker user with that email when there is one; nobody sees another's conversations.
-- One call per page: p = {owner, action: ask | rename | delete | view, conv,
-- question, answer, failed, title, open}. «ask» saves the turn (a new conversation when conv is empty or not the
-- owner's) and names a new conversation from the assistant's title, else from the question; «rename» names it by hand
-- (never renamed automatically after that); «delete» removes it. Conversations are deleted 30 days after their last
-- message. Returns {current: {id, title, titleSource, messages}, conversations: [{id, title, updatedAt, count}], retentionDays}.
CREATE OR REPLACE FUNCTION tracker_chat(p jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  v_owner text := lower(NULLIF(btrim(p->>'owner'), ''));
  v_action text := COALESCE(p->>'action', 'view');
  v_conv int; v_title text := NULLIF(left(btrim(regexp_replace(COALESCE(p->>'title', ''), '\s+', ' ', 'g')), 80), '');
  v_q text := NULLIF(btrim(COALESCE(p->>'question', '')), '');
  v_msg int := CASE WHEN COALESCE(p->>'message', '') ~ '^\d{1,9}$' THEN (p->>'message')::int END;
  v_retry int := CASE WHEN COALESCE(p->>'retry', '') ~ '^\d{1,9}$' THEN (p->>'retry')::int END;
  v_sugg jsonb;
BEGIN
  DELETE FROM "ChatConversation" WHERE "updatedAt" < now() - interval '30 days';
  IF v_owner IS NULL THEN RETURN jsonb_build_object('retentionDays', 30, 'current', NULL, 'conversations', '[]'::jsonb); END IF;
  SELECT id INTO v_conv FROM "ChatConversation"
   WHERE owner = v_owner AND id = CASE WHEN COALESCE(p->>'conv', '') ~ '^\d{1,9}$' THEN (p->>'conv')::int END;
  IF v_action = 'ask' AND v_q IS NOT NULL THEN
    IF v_conv IS NULL THEN
      INSERT INTO "ChatConversation" (owner, "userId", title, "titleSource")
      VALUES (v_owner, (SELECT id FROM "User" WHERE lower(email) = v_owner), COALESCE(v_title, left(regexp_replace(v_q, '\s+', ' ', 'g'), 60)), CASE WHEN v_title IS NULL THEN 'QUESTION' ELSE 'MODEL' END)
      RETURNING id INTO v_conv;
    ELSIF v_title IS NOT NULL THEN
      -- A conversation still named after its first question gets the assistant's title once one comes.
      UPDATE "ChatConversation" SET title = v_title, "titleSource" = 'MODEL' WHERE id = v_conv AND "titleSource" = 'QUESTION';
    END IF;
    -- «إعادة المحاولة»: the failed answer being retried is replaced by this one.
    IF v_retry IS NOT NULL THEN DELETE FROM "ChatMessage" WHERE id = v_retry AND "conversationId" = v_conv AND failed; END IF;
    -- Up to three suggested follow-up questions, each 3 to 120 characters.
    SELECT jsonb_agg(x) INTO v_sugg FROM (
      SELECT left(btrim(x), 120) AS x FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(p->'suggestions') = 'array' THEN p->'suggestions' ELSE '[]'::jsonb END) x
      WHERE length(btrim(x)) >= 3 LIMIT 3) s;
    INSERT INTO "ChatMessage" ("conversationId", question, answer, failed, suggestions)
    VALUES (v_conv, left(v_q, 500), left(COALESCE(p->>'answer', ''), 8000), COALESCE((p->>'failed')::boolean, false), v_sugg);
    UPDATE "ChatConversation" SET "updatedAt" = now() WHERE id = v_conv;
  ELSIF v_action = 'rename' AND v_conv IS NOT NULL AND v_title IS NOT NULL THEN
    UPDATE "ChatConversation" SET title = v_title, "titleSource" = 'USER' WHERE id = v_conv;
  ELSIF v_action = 'rate' AND v_conv IS NOT NULL AND v_msg IS NOT NULL THEN
    -- 👍 1, 👎 -1, 0 clears; only answers that were given (not failed ones) can be rated.
    UPDATE "ChatMessage" SET rating = NULLIF(CASE WHEN p->>'rating' IN ('1', '-1') THEN (p->>'rating')::int ELSE 0 END, 0), "ratedAt" = now()
     WHERE id = v_msg AND "conversationId" = v_conv AND NOT failed;
  ELSIF v_action = 'delete' AND v_conv IS NOT NULL THEN
    DELETE FROM "ChatConversation" WHERE id = v_conv;
    v_conv := NULL;
  ELSIF v_action = 'view' THEN
    SELECT id INTO v_conv FROM "ChatConversation"
     WHERE owner = v_owner AND id = CASE WHEN COALESCE(p->>'open', '') ~ '^\d{1,9}$' THEN (p->>'open')::int END;
  END IF;
  RETURN jsonb_build_object(
    'retentionDays', 30,
    'current', (SELECT jsonb_build_object('id', c.id, 'title', c.title, 'titleSource', c."titleSource", 'updatedAt', c."updatedAt" AT TIME ZONE current_setting('TimeZone'),
                  'messages', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', m.id, 'q', m.question, 'a', m.answer, 'failed', m.failed, 'rating', m.rating, 'suggestions', COALESCE(m.suggestions, '[]'::jsonb), 'at', m."createdAt" AT TIME ZONE current_setting('TimeZone')) ORDER BY m.id)
                                        FROM "ChatMessage" m WHERE m."conversationId" = c.id), '[]'::jsonb))
                FROM "ChatConversation" c WHERE c.id = v_conv),
    'conversations', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'updatedAt', c."updatedAt" AT TIME ZONE current_setting('TimeZone'),
                                 'count', (SELECT count(*) FROM "ChatMessage" m WHERE m."conversationId" = c.id)) ORDER BY c."updatedAt" DESC)
                               FROM (SELECT * FROM "ChatConversation" WHERE owner = v_owner ORDER BY "updatedAt" DESC LIMIT 100) c), '[]'::jsonb));
END;
$$;

-- In-app feedback from testers (7 Dec 2026): «إرسال ملاحظة» on every page of the dashboard, triaged on «ملاحظات الاختبار».
-- p.action 'new': kind PROBLEM|SUGGESTION, priority HIGH|MEDIUM|LOW, page, url, projectRef, checkNo (1-33), comment,
-- shot (base64, PNG/JPEG/WEBP up to 5 MB) and shotType. p.action 'update': id, status NEW|IN_PROGRESS|DONE, reply.
-- p_user is the sign-in name; it is linked to the tracker user with the same email when there is one.
CREATE OR REPLACE FUNCTION tracker_save_feedback(p jsonb, p_user text) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  v_action text := COALESCE(p->>'action', 'new');
  v_comment text := btrim(COALESCE(p->>'comment', ''));
  v_reply text := NULLIF(btrim(COALESCE(p->>'reply', '')), '');
  v_check int; v_shot bytea; v_type text := lower(COALESCE(p->>'shotType', '')); v_id int; v_old record;
BEGIN
  -- «إرسال إلى ITSD» from the side panel: hand the item to the email step (which checks the ITSD address).
  IF v_action = 'itsd' THEN
    v_id := NULLIF(p->>'id', '')::int;
    IF NOT EXISTS (SELECT 1 FROM "Feedback" WHERE id = v_id) THEN
      RETURN jsonb_build_object('ok', false, 'form', 'feedback', 'action', 'itsd', 'error', 'الملاحظة غير موجودة');
    END IF;
    RETURN jsonb_build_object('ok', true, 'form', 'feedback', 'action', 'itsd', 'id', v_id, 'mail', tracker_feedback_mail(v_id));
  END IF;
  IF v_action = 'update' THEN
    IF COALESCE(p->>'status', '') NOT IN ('NEW', 'IN_PROGRESS', 'DONE') THEN
      RETURN jsonb_build_object('ok', false, 'form', 'feedback', 'action', 'update', 'error', 'اختر حالة الملاحظة');
    END IF;
    IF length(COALESCE(v_reply, '')) > 2000 THEN
      RETURN jsonb_build_object('ok', false, 'form', 'feedback', 'action', 'update', 'error', 'الرد أطول من 2000 حرف');
    END IF;
    SELECT id, status, reply INTO v_old FROM "Feedback" WHERE id = NULLIF(p->>'id', '')::int;
    IF v_old.id IS NULL THEN RETURN jsonb_build_object('ok', false, 'form', 'feedback', 'action', 'update', 'error', 'الملاحظة غير موجودة'); END IF;
    -- The list's one-click step («بدء المعالجة»، «تمّت المعالجة») sends no reply: the reply stays as it was.
    IF NOT p ? 'reply' THEN v_reply := v_old.reply; END IF;
    IF v_old.status = p->>'status' AND v_old.reply IS NOT DISTINCT FROM v_reply THEN
      RETURN jsonb_build_object('ok', true, 'form', 'feedback', 'action', 'update', 'id', v_old.id, 'changed', false);
    END IF;
    UPDATE "Feedback" SET status = p->>'status', reply = v_reply, "updatedBy" = NULLIF(p_user, ''), "updatedAt" = now() WHERE id = v_old.id;
    RETURN jsonb_build_object('ok', true, 'form', 'feedback', 'action', 'update', 'id', v_old.id, 'changed', true, 'status', p->>'status');
  END IF;

  IF COALESCE(p->>'kind', '') NOT IN ('PROBLEM', 'SUGGESTION') THEN
    RETURN jsonb_build_object('ok', false, 'form', 'feedback', 'action', 'new', 'error', 'اختر نوع الملاحظة: مشكلة أو اقتراح');
  END IF;
  IF COALESCE(p->>'priority', '') NOT IN ('HIGH', 'MEDIUM', 'LOW') THEN
    RETURN jsonb_build_object('ok', false, 'form', 'feedback', 'action', 'new', 'error', 'اختر الأولوية');
  END IF;
  IF length(v_comment) < 3 THEN
    RETURN jsonb_build_object('ok', false, 'form', 'feedback', 'action', 'new', 'error', 'اكتب الملاحظة');
  END IF;
  IF length(v_comment) > 4000 THEN
    RETURN jsonb_build_object('ok', false, 'form', 'feedback', 'action', 'new', 'error', 'الملاحظة أطول من 4000 حرف');
  END IF;
  IF COALESCE(p->>'checkNo', '') ~ '^\d{1,3}$' THEN
    v_check := (p->>'checkNo')::int;
    IF v_check NOT BETWEEN 1 AND 33 THEN v_check := NULL; END IF;
  END IF;
  IF COALESCE(p->>'shot', '') <> '' THEN
    IF v_type NOT IN ('image/png', 'image/jpeg', 'image/webp') THEN
      RETURN jsonb_build_object('ok', false, 'form', 'feedback', 'action', 'new', 'error', 'لقطة الشاشة يجب أن تكون صورة PNG أو JPG');
    END IF;
    BEGIN
      v_shot := decode(regexp_replace(p->>'shot', '\s', '', 'g'), 'base64');
    EXCEPTION WHEN others THEN
      RETURN jsonb_build_object('ok', false, 'form', 'feedback', 'action', 'new', 'error', 'تعذّرت قراءة لقطة الشاشة، أرفقها مرة أخرى');
    END;
    IF length(v_shot) > 5 * 1024 * 1024 THEN
      RETURN jsonb_build_object('ok', false, 'form', 'feedback', 'action', 'new', 'error', 'لقطة الشاشة أكبر من 5 ميغابايت');
    END IF;
  END IF;
  INSERT INTO "Feedback" (author, "userId", kind, priority, page, url, "projectRef", "checkNo", comment, screenshot, "screenshotType")
  VALUES (COALESCE(NULLIF(btrim(p_user), ''), 'غير معروف'),
          (SELECT id FROM "User" WHERE lower(email) = lower(btrim(p_user)) LIMIT 1),
          p->>'kind', p->>'priority', left(COALESCE(NULLIF(btrim(p->>'page'), ''), 'غير محددة'), 300), left(NULLIF(btrim(p->>'url'), ''), 1000),
          NULLIF(btrim(COALESCE(p->>'projectRef', '')), ''), v_check, v_comment, v_shot, CASE WHEN v_shot IS NULL THEN NULL ELSE v_type END)
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('ok', true, 'form', 'feedback', 'action', 'new', 'id', v_id, 'screenshot', v_shot IS NOT NULL, 'mail', tracker_feedback_mail(v_id));
END;
$$;

-- What the ITSD email needs about one feedback item (the dashboard's «Email ITSD» step), screenshot as base64.
CREATE OR REPLACE FUNCTION tracker_feedback_mail(p_id int) RETURNS jsonb
LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object('id', f.id, 'kind', f.kind, 'priority', f.priority, 'page', f.page, 'url', f.url, 'projectRef', f."projectRef",
           'checkNo', f."checkNo", 'comment', f.comment, 'author', f.author, 'createdAt', f."createdAt" AT TIME ZONE current_setting('TimeZone'),
           'shot', CASE WHEN f.screenshot IS NOT NULL THEN translate(encode(f.screenshot, 'base64'), E'\n', '') END, 'shotType', f."screenshotType")
  FROM "Feedback" f WHERE f.id = p_id;
$$;

-- Records whether the ITSD email went out (shown on «متابعة الملاحظات»). A failure never undoes the saved feedback.
CREATE OR REPLACE FUNCTION tracker_feedback_itsd(p_id int, p_ok boolean, p_to text, p_error text) RETURNS jsonb
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "Feedback" SET "itsdStatus" = CASE WHEN p_ok THEN 'SENT' ELSE 'FAILED' END, "itsdAt" = now(),
         "itsdTo" = NULLIF(btrim(COALESCE(p_to, '')), ''), "itsdError" = CASE WHEN p_ok THEN NULL ELSE left(COALESCE(NULLIF(btrim(p_error), ''), 'خطأ غير معروف'), 500) END
   WHERE id = p_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'id', p_id); END IF;
  RETURN jsonb_build_object('ok', true, 'id', p_id, 'sent', p_ok, 'to', p_to, 'error', CASE WHEN p_ok THEN NULL ELSE p_error END);
END;
$$;

-- The dashboard language of one person (عربي / English, 7 Dec 2026), from the switch in the side menu.
CREATE OR REPLACE FUNCTION tracker_set_language(p_owner text, p_lang text) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE v_owner text := lower(NULLIF(btrim(p_owner), ''));
BEGIN
  IF v_owner IS NULL OR p_lang NOT IN ('ar', 'en') THEN RETURN jsonb_build_object('ok', false, 'form', 'lang'); END IF;
  INSERT INTO "UserPreference" (owner, "userId", language, "updatedAt")
  VALUES (v_owner, (SELECT u.id FROM "User" u WHERE lower(u.email) = v_owner AND NOT EXISTS (SELECT 1 FROM "UserPreference" x WHERE x."userId" = u.id AND x.owner <> v_owner)), p_lang, now())
  ON CONFLICT (owner) DO UPDATE SET language = EXCLUDED.language, "updatedAt" = now();
  RETURN jsonb_build_object('ok', true, 'form', 'lang', 'lang', p_lang);
END;
$$;
