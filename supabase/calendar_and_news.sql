-- ============================================================
-- Holy Garden EMIS: Calendar Holidays & News REST Schema
-- ============================================================

-- 1. Table for School & Public Holidays / Calendar Events
CREATE TABLE IF NOT EXISTS public.calendar_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bs_year INT NOT NULL,
    bs_month INT NOT NULL,
    bs_day INT NOT NULL,
    title TEXT NOT NULL,
    title_en TEXT,
    category TEXT DEFAULT 'holiday', -- 'holiday', 'nepse_closure', 'exam', 'vacation', 'event'
    is_closed_day BOOLEAN DEFAULT true,
    description TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Index for fast date lookups
CREATE INDEX IF NOT EXISTS idx_calendar_events_bs ON public.calendar_events (bs_year, bs_month, bs_day);

-- 2. Table for News & Announcements Feed
CREATE TABLE IF NOT EXISTS public.news_articles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    snippet TEXT,
    content TEXT,
    link TEXT,
    source TEXT NOT NULL, -- e.g. 'Holy Garden School', 'NEPSE Market', 'OnlineKhabar'
    category TEXT DEFAULT 'School', -- 'School', 'NEPSE', 'Education', 'National'
    image_url TEXT,
    published_at TIMESTAMPTZ DEFAULT now(),
    is_pinned BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_news_published_at ON public.news_articles (published_at DESC);

-- 3. Row-Level Security (RLS) Policies
ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.news_articles ENABLE ROW LEVEL SECURITY;

-- Allow everyone (authenticated and anonymous) to read holidays & news
DROP POLICY IF EXISTS "Public read access for calendar events" ON public.calendar_events;
CREATE POLICY "Public read access for calendar events"
    ON public.calendar_events FOR SELECT USING (true);

DROP POLICY IF EXISTS "Public read access for news articles" ON public.news_articles;
CREATE POLICY "Public read access for news articles"
    ON public.news_articles FOR SELECT USING (true);

-- Allow admins to insert, update, or delete
DROP POLICY IF EXISTS "Admin write access for calendar events" ON public.calendar_events;
CREATE POLICY "Admin write access for calendar events"
    ON public.calendar_events FOR ALL
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admin write access for news articles" ON public.news_articles;
CREATE POLICY "Admin write access for news articles"
    ON public.news_articles FOR ALL
    USING (public.is_admin())
    WITH CHECK (public.is_admin());
