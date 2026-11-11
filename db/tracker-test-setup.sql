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
    recipients jsonb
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
    "orgUnitId" integer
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
    "isLead" boolean DEFAULT false NOT NULL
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
    "typeId" integer NOT NULL,
    nature public."Nature",
    "workingDays" integer NOT NULL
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
-- Name: Entity id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Entity" ALTER COLUMN id SET DEFAULT nextval('public."Entity_id_seq"'::regclass);


--
-- Name: InboundEmail id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."InboundEmail" ALTER COLUMN id SET DEFAULT nextval('public."InboundEmail_id_seq"'::regclass);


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
-- Data for Name: Holiday; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: InboundEmail; Type: TABLE DATA; Schema: public; Owner: -
--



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

INSERT INTO public."SlaRule" VALUES (1, 1, NULL, 20);
INSERT INTO public."SlaRule" VALUES (2, 2, NULL, 20);
INSERT INTO public."SlaRule" VALUES (3, 2, 'NON_LEGISLATIVE', 5);
INSERT INTO public."SlaRule" VALUES (4, 3, NULL, 20);
INSERT INTO public."SlaRule" VALUES (5, 4, NULL, 20);
INSERT INTO public."SlaRule" VALUES (6, 4, 'NON_LEGISLATIVE', 5);
INSERT INTO public."SlaRule" VALUES (7, 5, NULL, 20);
INSERT INTO public."SlaRule" VALUES (8, 5, 'NON_LEGISLATIVE', 5);
INSERT INTO public."SlaRule" VALUES (9, 6, NULL, 20);
INSERT INTO public."SlaRule" VALUES (10, 7, NULL, 20);
INSERT INTO public."SlaRule" VALUES (11, 8, NULL, 20);
INSERT INTO public."SlaRule" VALUES (12, 9, NULL, 20);
INSERT INTO public."SlaRule" VALUES (13, 10, NULL, 20);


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

INSERT INTO public."User" VALUES (1, NULL, 'agent@system.local', 'المساعد الذكي', 'ASSISTANT', true, '2026-11-11 05:57:23.267');


--
-- Data for Name: _prisma_migrations; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public._prisma_migrations VALUES ('617b7e94-9560-4ca3-abbf-c906ad7f0a37', 'efe475cfd673b24c69c372f6ccaea4ff334cbee95d11583eef807117b56381cc', '2026-11-11 05:57:22.34773+00', '20261105095210_init', NULL, NULL, '2026-11-11 05:57:22.299501+00', 1);
INSERT INTO public._prisma_migrations VALUES ('f5f737d6-5fbe-4efc-8379-e5a0c07368a5', 'e4406aa0fa3f7b5003327dfd00dd3cccb91a0e55844532d102220f235ae0a427', '2026-11-11 05:57:22.355026+00', '20261106053011_inbound_email', NULL, NULL, '2026-11-11 05:57:22.348559+00', 1);
INSERT INTO public._prisma_migrations VALUES ('90b729f3-9bac-4ecc-93f3-5bb6891dab04', 'fa8744cee8124c093c830d879de39870931f2e5fca34b263ba5a00e52796ee5b', '2026-11-11 05:57:22.361596+00', '20261109094455_org_units', NULL, NULL, '2026-11-11 05:57:22.355472+00', 1);
INSERT INTO public._prisma_migrations VALUES ('c9c6c233-e964-4174-930e-fa5dd670860e', '3988e535b49fec62544fc4e265c9ca8a94061fbcd892f18f1b7971ea53161075', '2026-11-11 05:57:22.365216+00', '20261109100343_sector_tree', NULL, NULL, '2026-11-11 05:57:22.361941+00', 1);
INSERT INTO public._prisma_migrations VALUES ('d8220512-35fa-4a21-9919-85fd967a7ff2', 'ff9ba4a610709ceb62608db675e5dc545cc7e0bff30fa099aff0141be48c1260', '2026-11-11 05:57:22.367969+00', '20261110080000_email_outlook_link', NULL, NULL, '2026-11-11 05:57:22.365687+00', 1);
INSERT INTO public._prisma_migrations VALUES ('000bbdcb-a5ce-4c4d-8596-a71003497209', '02132717dd480fe48c5400f6c9ed972d4d1dd8ad576bd3b67b723793193d102b', '2026-11-11 05:57:22.372265+00', '20261111060000_team_assignment', NULL, NULL, '2026-11-11 05:57:22.368712+00', 1);


--
-- Name: AuditLog_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."AuditLog_id_seq"', 1, false);


--
-- Name: Channel_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."Channel_id_seq"', 6, true);


--
-- Name: Entity_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."Entity_id_seq"', 75, true);


--
-- Name: InboundEmail_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."InboundEmail_id_seq"', 1, false);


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

SELECT pg_catalog.setval('public."SlaRule_id_seq"', 13, true);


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
-- Name: Entity Entity_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Entity"
    ADD CONSTRAINT "Entity_pkey" PRIMARY KEY (id);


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
-- Name: Entity_nameAr_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "Entity_nameAr_key" ON public."Entity" USING btree ("nameAr");


--
-- Name: InboundEmail_messageId_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "InboundEmail_messageId_key" ON public."InboundEmail" USING btree ("messageId");


--
-- Name: InboundEmail_status_createdAt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "InboundEmail_status_createdAt_idx" ON public."InboundEmail" USING btree (status, "createdAt");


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
-- Name: SlaRule_typeId_nature_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "SlaRule_typeId_nature_key" ON public."SlaRule" USING btree ("typeId", nature);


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
-- Name: SlaRule SlaRule_typeId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."SlaRule"
    ADD CONSTRAINT "SlaRule_typeId_fkey" FOREIGN KEY ("typeId") REFERENCES public."ProjectType"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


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
-- PostgreSQL database dump complete
--



-- Test mode only: lets the n8n workflow write to the tracker database directly, before the
-- backend API is deployed. Same tables as the backend, so the data stays when the API arrives.
-- The rules follow the backend's /api/agent/email-updates (simplified); once the API runs,
-- switch to n8n/mailbox-ingestion.workflow.json and drop these functions:
--   DROP FUNCTION tracker_review_email(int, text, jsonb, boolean, text); DROP FUNCTION tracker_ingest_email(jsonb, numeric);
--   DROP FUNCTION tracker_apply_extraction(int, jsonb, numeric, boolean, boolean, text); DROP FUNCTION tracker_agent_context();

-- Lists the model needs to classify and match an email.
CREATE OR REPLACE FUNCTION tracker_agent_context() RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object(
    'types', (SELECT jsonb_agg(jsonb_build_object('code', code, 'nameAr', "nameAr", 'hasNature', "hasNature") ORDER BY "sortOrder") FROM "ProjectType"),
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
      WHERE s.holder <> 'CLOSED' OR p."updatedAt" > now() - interval '90 days'), '[]'::jsonb)
  );
$$;

-- Checks an extraction and, when it fits, creates or updates the project. Used by the mailbox
-- (p_review = false: low confidence and possible confidentiality hold the email for review) and by the
-- review screen (p_review = true: the reviewer's corrected extraction is applied as they confirmed it).
CREATE OR REPLACE FUNCTION tracker_apply_extraction(p_email_id int, x jsonb, auto_apply numeric, p_review boolean,
                                                    p_confidential boolean DEFAULT false, p_reviewer text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  v_email_id int := p_email_id;
  intent text := CASE WHEN jsonb_typeof(x) = 'object' THEN x->>'intent' END;
  conf numeric := CASE WHEN jsonb_typeof(x->'confidence') = 'number' THEN (x->>'confidence')::numeric ELSE 0 END;
  pr jsonb := COALESCE(x->'project', '{}');
  up jsonb := COALESCE(x->'update', '{}');
  email_day date := (SELECT ("receivedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Dubai')::date FROM "InboundEmail" WHERE id = p_email_id);
  today date := (now() AT TIME ZONE 'Asia/Dubai')::date;
  reasons text[] := '{}';
  v_agent int; v_actor int; v_source "EventSource"; v_type "ProjectType"%ROWTYPE; v_status_id int; v_status_name text;
  v_entity int; v_channel int; v_project "Project"%ROWTYPE; v_ref text; v_n int; v_last "Round"%ROWTYPE;
  v_received date; v_replied date; v_old_status text; v_unit "OrgUnit"%ROWTYPE; v_old_unit text;
BEGIN
  IF intent IS NULL OR intent NOT IN ('new_project', 'update_project') THEN
    RETURN jsonb_build_object('id', v_email_id, 'status', 'INVALID', 'reason', 'نوع الطلب غير معروف');
  END IF;
  -- Check everything before changing anything.
  -- Dates must be YYYY-MM-DD; anything else (e.g. 05/11/2026, which is ambiguous) goes to review.
  IF NULLIF(up->>'receivedAt', '') IS NOT NULL THEN
    IF up->>'receivedAt' ~ '^\d{4}-\d{2}-\d{2}$' THEN
      BEGIN v_received := (up->>'receivedAt')::date; EXCEPTION WHEN others THEN reasons := reasons || ('تاريخ ورود غير صالح: ' || (up->>'receivedAt')); END;
    ELSE reasons := reasons || ('تاريخ ورود غير صالح: ' || (up->>'receivedAt')); END IF;
  END IF;
  IF NULLIF(up->>'repliedAt', '') IS NOT NULL THEN
    IF up->>'repliedAt' ~ '^\d{4}-\d{2}-\d{2}$' THEN
      BEGIN v_replied := (up->>'repliedAt')::date; EXCEPTION WHEN others THEN reasons := reasons || ('تاريخ رد غير صالح: ' || (up->>'repliedAt')); END;
    ELSE reasons := reasons || ('تاريخ رد غير صالح: ' || (up->>'repliedAt')); END IF;
  END IF;
  IF v_received > today OR v_replied > today THEN reasons := reasons || 'تاريخ في المستقبل'::text; END IF;
  IF NULLIF(up->>'statusCode', '') IS NOT NULL THEN
    SELECT id, "nameAr" INTO v_status_id, v_status_name FROM "Status" WHERE code = up->>'statusCode';
    IF NOT FOUND THEN reasons := reasons || ('حالة غير معروفة: ' || (up->>'statusCode')); END IF;
  END IF;
  IF NULLIF(pr->>'departmentCode', '') IS NOT NULL THEN
    SELECT * INTO v_unit FROM "OrgUnit" WHERE code = pr->>'departmentCode' AND active;
    IF NOT FOUND THEN reasons := reasons || ('إدارة غير معروفة: ' || (pr->>'departmentCode')); END IF;
  END IF;
  IF NOT p_review AND conf < auto_apply THEN reasons := reasons || format('ثقة النموذج %s أقل من %s', conf, auto_apply); END IF;

  IF intent = 'new_project' THEN
    IF NULLIF(pr->>'title', '') IS NULL THEN reasons := reasons || 'لا يوجد عنوان للمشروع'::text; END IF;
    SELECT * INTO v_type FROM "ProjectType" WHERE code = pr->>'typeCode';
    IF NOT FOUND THEN reasons := reasons || ('نوع المشروع غير معروف: ' || COALESCE(pr->>'typeCode', '—')); END IF;
    IF NULLIF(pr->>'entityName', '') IS NOT NULL THEN
      SELECT id INTO v_entity FROM "Entity" WHERE "nameAr" = btrim(regexp_replace(pr->>'entityName', '\s+', ' ', 'g'));
      IF NOT FOUND THEN reasons := reasons || ('الجهة غير موجودة في القائمة: ' || (pr->>'entityName')); END IF;
    END IF;
    IF NOT p_review AND x->'confidentialHint' = 'true'::jsonb THEN reasons := reasons || 'قد يكون المشروع سرياً؛ يلزم تحديد قائمة الاطلاع'::text; END IF;
  ELSE
    SELECT * INTO v_project FROM "Project" WHERE ref = x->>'matchRef';
    IF NOT FOUND THEN reasons := reasons || ('المرجع غير موجود: ' || COALESCE(x->>'matchRef', '—')); END IF;
  END IF;

  IF array_length(reasons, 1) > 0 THEN
    IF p_review THEN
      -- A reviewer's correction that still does not fit changes nothing; the reasons are shown to them.
      RETURN jsonb_build_object('id', v_email_id, 'status', 'INVALID', 'reason', array_to_string(reasons, ' · '));
    END IF;
    UPDATE "InboundEmail" SET status = 'PENDING_REVIEW', reason = array_to_string(reasons, ' · '), "projectId" = v_project.id WHERE id = v_email_id;
    RETURN jsonb_build_object('id', v_email_id, 'status', 'PENDING_REVIEW', 'reason', array_to_string(reasons, ' · '));
  END IF;

  SELECT id INTO v_agent FROM "User" WHERE email = 'agent@system.local';
  -- Changes approved on the review screen are the reviewer's, not the agent's.
  v_source := CASE WHEN p_review THEN 'USER' ELSE 'AGENT' END::"EventSource";
  v_actor := CASE WHEN p_review THEN NULL ELSE v_agent END;

  IF intent = 'new_project' THEN
    SELECT id INTO v_channel FROM "Channel" WHERE "nameAr" = COALESCE(pr->>'channelName', 'البريد الإلكتروني');
    IF NOT FOUND THEN SELECT id INTO v_channel FROM "Channel" WHERE "nameAr" = 'البريد الإلكتروني'; END IF;
    v_received := COALESCE(v_received, email_day);
    INSERT INTO "RefCounter" (prefix, year, last) VALUES (v_type."refPrefix", extract(year FROM v_received)::int, 1)
      ON CONFLICT (prefix, year) DO UPDATE SET last = "RefCounter".last + 1 RETURNING last INTO v_n;
    v_ref := format('%s-%s-%s', v_type."refPrefix", extract(year FROM v_received)::int, lpad(v_n::text, 4, '0'));
    INSERT INTO "Project" (ref, title, "typeId", "statusId", "entityId", "channelId", "orgUnitId", nature, "firstReceivedAt", "lastAction", confidential, "updatedAt")
    VALUES (v_ref, btrim(pr->>'title'), v_type.id, COALESCE(v_status_id, (SELECT id FROM "Status" WHERE code = 'UNDER_STUDY')),
            v_entity, v_channel, v_unit.id, CASE WHEN v_type."hasNature" AND pr->>'nature' IN ('LEGISLATIVE', 'NON_LEGISLATIVE') THEN (pr->>'nature')::"Nature" END,
            v_received, NULLIF(up->>'action', ''), p_review AND p_confidential, now())
    RETURNING * INTO v_project;
    INSERT INTO "Round" ("projectId", number, "receivedAt", "repliedAt") VALUES (v_project.id, 1, v_received, CASE WHEN v_replied >= v_received THEN v_replied END);
    INSERT INTO "ProjectEvent" ("projectId", kind, text, source, "actorUserId", "emailId")
    VALUES (v_project.id, 'CREATED', 'أُنشئ المشروع ' || v_ref || COALESCE(' وأُسند إلى ' || v_unit."nameAr", ''), v_source, v_actor, v_email_id);
  ELSE
    SELECT * INTO v_last FROM "Round" WHERE "projectId" = v_project.id ORDER BY number DESC LIMIT 1;
    -- A reply closes the open round; a new receipt opens the next one.
    IF v_replied IS NOT NULL AND v_last.id IS NOT NULL AND v_last."repliedAt" IS NULL AND v_replied >= v_last."receivedAt" THEN
      UPDATE "Round" SET "repliedAt" = v_replied WHERE id = v_last.id;
      INSERT INTO "ProjectEvent" ("projectId", kind, text, data, source, "actorUserId", "emailId")
      VALUES (v_project.id, 'ROUND_REPLIED', format('تم الرد على الجولة %s بتاريخ %s', v_last.number, v_replied),
              jsonb_build_object('number', v_last.number, 'repliedAt', v_replied), v_source, v_actor, v_email_id);
      v_last."repliedAt" := v_replied;
    END IF;
    IF v_received IS NOT NULL AND (v_last.id IS NULL OR (v_last."repliedAt" IS NOT NULL AND v_received >= v_last."repliedAt")) THEN
      v_n := COALESCE(v_last.number, 0) + 1;
      INSERT INTO "Round" ("projectId", number, "receivedAt") VALUES (v_project.id, v_n, v_received);
      INSERT INTO "ProjectEvent" ("projectId", kind, text, data, source, "actorUserId", "emailId")
      VALUES (v_project.id, 'ROUND_OPENED', format('ورد المشروع (الجولة %s) بتاريخ %s', v_n, v_received),
              jsonb_build_object('number', v_n, 'receivedAt', v_received), v_source, v_actor, v_email_id);
    END IF;
    IF v_status_id IS NOT NULL AND v_status_id <> v_project."statusId" THEN
      SELECT "nameAr" INTO v_old_status FROM "Status" WHERE id = v_project."statusId";
      INSERT INTO "ProjectEvent" ("projectId", kind, text, source, "actorUserId", "emailId")
      VALUES (v_project.id, 'STATUS_CHANGED', format('تغيّرت الحالة من «%s» إلى «%s»', v_old_status, v_status_name), v_source, v_actor, v_email_id);
    END IF;
    IF v_unit.id IS NOT NULL AND v_unit.id IS DISTINCT FROM v_project."orgUnitId" THEN
      SELECT "nameAr" INTO v_old_unit FROM "OrgUnit" WHERE id = v_project."orgUnitId";
      INSERT INTO "ProjectEvent" ("projectId", kind, text, data, source, "actorUserId", "emailId")
      VALUES (v_project.id, 'TRANSFERRED',
              CASE WHEN v_old_unit IS NULL THEN format('أُسند المشروع إلى «%s»', v_unit."nameAr") ELSE format('أُحيل المشروع من «%s» إلى «%s»', v_old_unit, v_unit."nameAr") END,
              jsonb_build_object('from', (SELECT code FROM "OrgUnit" WHERE id = v_project."orgUnitId"), 'to', v_unit.code), v_source, v_actor, v_email_id);
    END IF;
    UPDATE "Project" SET "statusId" = COALESCE(v_status_id, "statusId"), "orgUnitId" = COALESCE(v_unit.id, "orgUnitId"), "lastAction" = COALESCE(NULLIF(up->>'action', ''), "lastAction"),
      "firstReceivedAt" = COALESCE("firstReceivedAt", v_received), "updatedAt" = now()
    WHERE id = v_project.id;
    v_ref := v_project.ref;
  END IF;

  IF NULLIF(up->>'action', '') IS NOT NULL THEN
    INSERT INTO "ProjectEvent" ("projectId", kind, text, source, "actorUserId", "emailId")
    VALUES (v_project.id, 'ACTION', up->>'action', v_source, v_actor, v_email_id);
  END IF;
  -- Team members on the email, or named in it; otherwise the department head (new projects only).
  PERFORM tracker_auto_assign(v_project.id, v_email_id, v_source, v_actor);
  UPDATE "InboundEmail" SET status = 'APPLIED', "projectId" = v_project.id, "finalExtraction" = x,
    reason = CASE WHEN p_review THEN COALESCE('اعتمدها ' || NULLIF(p_reviewer, ''), 'اعتُمدت من المراجعة') ELSE x->>'reason' END,
    edited = p_review AND x IS DISTINCT FROM extraction, "reviewedAt" = CASE WHEN p_review THEN now() END
  WHERE id = v_email_id;
  RETURN jsonb_build_object('id', v_email_id, 'status', 'APPLIED', 'projectRef', v_ref);
END;
$$;

-- Records one email (once per message id) and applies the model's extraction when it is
-- confident and complete; otherwise leaves it PENDING_REVIEW with the reasons.
CREATE OR REPLACE FUNCTION tracker_ingest_email(payload jsonb, auto_apply numeric DEFAULT 0.85) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  em jsonb := payload->'email';
  x jsonb := payload->'extraction';
  intent text := CASE WHEN jsonb_typeof(x) = 'object' THEN x->>'intent' END;
  conf numeric := CASE WHEN jsonb_typeof(x->'confidence') = 'number' THEN (x->>'confidence')::numeric ELSE 0 END;
  v_email_id int;
BEGIN
  SELECT id INTO v_email_id FROM "InboundEmail" WHERE "messageId" = em->>'messageId';
  IF FOUND THEN
    -- An email whose model answer could not be read is tried again; anything else is kept as it is.
    IF EXISTS (SELECT 1 FROM "InboundEmail" ie WHERE ie.id = v_email_id AND ie.status = 'FAILED' AND ie.intent IS NULL AND ie."projectId" IS NULL AND ie."reviewedAt" IS NULL) THEN
      DELETE FROM "InboundEmail" WHERE id = v_email_id;
    ELSE
      RETURN jsonb_build_object('duplicate', true, 'id', v_email_id);
    END IF;
  END IF;

  INSERT INTO "InboundEmail" ("messageId", "fromAddress", subject, "receivedAt", "bodyText", "webLink", attachments, recipients, model, extraction, confidence, intent, status, reason)
  VALUES (em->>'messageId', COALESCE(em->>'from', ''), COALESCE(em->>'subject', ''), (em->>'receivedAt')::timestamptz,
          left(em->>'bodyText', 20000),
          -- Attachments stay in Outlook: the link opens the email there, and only names and sizes are kept.
          CASE WHEN em->>'webLink' ~ '^https://' THEN left(em->>'webLink', 2000) END,
          (SELECT jsonb_agg(jsonb_build_object('name', left(a->>'name', 500), 'contentType', COALESCE(left(a->>'contentType', 200), ''),
                                               'size', CASE WHEN jsonb_typeof(a->'size') = 'number' THEN (a->>'size')::bigint ELSE 0 END))
             FROM jsonb_array_elements(CASE WHEN jsonb_typeof(em->'attachments') = 'array' THEN em->'attachments' ELSE '[]'::jsonb END) a
            WHERE jsonb_typeof(a) = 'object' AND COALESCE(a->>'name', '') <> ''),
          (SELECT jsonb_agg(jsonb_build_object('address', lower(left(r->>'address', 320)), 'name', left(COALESCE(r->>'name', ''), 200),
                                               'kind', CASE WHEN r->>'kind' = 'cc' THEN 'cc' ELSE 'to' END))
             FROM jsonb_array_elements(CASE WHEN jsonb_typeof(em->'recipients') = 'array' THEN em->'recipients' ELSE '[]'::jsonb END) r
            WHERE jsonb_typeof(r) = 'object' AND COALESCE(r->>'address', '') LIKE '%@%'),
          payload->>'model', x, CASE WHEN x IS NULL THEN NULL ELSE conf END, intent,
          'FAILED', COALESCE(payload->>'error', 'لا توجد مخرجات من النموذج'))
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

-- The review screen's decision on a held email: 'apply' (with the reviewer's corrections in x), 'dismiss',
-- or 'unhide' (a possibly confidential email the reviewer checked and found not confidential).
CREATE OR REPLACE FUNCTION tracker_review_email(p_email_id int, p_decision text, x jsonb DEFAULT NULL,
                                                p_confidential boolean DEFAULT false, p_reviewer text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE
  v_status text;
BEGIN
  SELECT status::text INTO v_status FROM "InboundEmail" WHERE id = p_email_id FOR UPDATE;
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
  RETURN tracker_apply_extraction(p_email_id, x, 1, true, p_confidential, p_reviewer);
END;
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

-- Puts team members on a project from an email: anyone on it (from, to, cc) and anyone named in its
-- subject or text. When none of them is a team member and the project has no team yet, the head of the
-- project's department is assigned as lead. Never removes anyone.
CREATE OR REPLACE FUNCTION tracker_auto_assign(p_project_id int, p_email_id int, p_source "EventSource" DEFAULT 'AGENT', p_actor int DEFAULT NULL) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  v_email "InboundEmail"%ROWTYPE; v_addresses text[]; v_text text; v_found int[]; v_added int[]; v_dept_lead int; v_why text;
BEGIN
  SELECT * INTO v_email FROM "InboundEmail" WHERE id = p_email_id;
  IF NOT FOUND THEN RETURN; END IF;
  v_addresses := ARRAY(SELECT lower(btrim(v_email."fromAddress"))
                       UNION SELECT lower(btrim(r->>'address')) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_email.recipients) = 'array' THEN v_email.recipients ELSE '[]' END) r);
  v_text := ' ' || tracker_norm_ar(v_email.subject || ' ' || COALESCE(v_email."bodyText", '')) || ' ';
  v_found := ARRAY(
    SELECT t.id FROM "TeamMember" t WHERE t.active AND (
      lower(t.email) = ANY (v_addresses)
      OR EXISTS (SELECT 1 FROM unnest(t.aliases || t."nameAr") n
                 WHERE length(tracker_norm_ar(n)) >= 5 AND position(' ' || tracker_norm_ar(n) || ' ' IN v_text) > 0)));
  v_added := ARRAY(SELECT unnest(v_found) EXCEPT SELECT "teamMemberId" FROM "ProjectMember" WHERE "projectId" = p_project_id);
  v_why := 'من الرسالة';
  IF cardinality(v_found) = 0 AND NOT EXISTS (SELECT 1 FROM "ProjectMember" WHERE "projectId" = p_project_id) THEN
    SELECT u."leadMemberId" INTO v_dept_lead FROM "Project" p JOIN "OrgUnit" u ON u.id = p."orgUnitId"
      JOIN "TeamMember" t ON t.id = u."leadMemberId" AND t.active WHERE p.id = p_project_id;
    IF v_dept_lead IS NOT NULL THEN v_added := ARRAY[v_dept_lead]; v_why := 'رئيس الإدارة المختصة'; END IF;
  END IF;
  IF cardinality(v_added) = 0 THEN RETURN; END IF;
  INSERT INTO "ProjectMember" ("projectId", "teamMemberId", "isLead")
  SELECT p_project_id, i, COALESCE(i = v_dept_lead, false) AND NOT EXISTS (SELECT 1 FROM "ProjectMember" WHERE "projectId" = p_project_id AND "isLead") FROM unnest(v_added) i
  ON CONFLICT DO NOTHING;
  INSERT INTO "ProjectEvent" ("projectId", kind, text, data, source, "actorUserId", "emailId")
  VALUES (p_project_id, 'TEAM_CHANGED',
          format('فريق العمل: أُضيف %s (%s)', (SELECT string_agg("nameAr", '، ' ORDER BY "nameAr") FROM "TeamMember" WHERE id = ANY (v_added)), v_why),
          jsonb_build_object('added', to_jsonb(v_added), 'reason', CASE WHEN v_dept_lead IS NOT NULL THEN 'department_lead' ELSE 'email' END),
          p_source, p_actor, p_email_id);
END;
$$;
