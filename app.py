import os
import json
import hashlib
import time
import requests
import feedparser
from bs4 import BeautifulSoup
from flask import Flask, render_template, jsonify, request

app = Flask(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
CACHE_FILE = "cache.json"
CACHE_EXPIRY = 3600  # 1 hour in seconds

def generate_tweet_text(date, note_type, content_text, link):
    """Generate a clean, professional tweet draft within the character limit."""
    emoji_map = {
        "feature": "🚀",
        "change": "⚙️",
        "deprecation": "⚠️",
        "fix": "🛠️",
        "security": "🔒",
        "announcement": "📢"
    }
    
    emoji = emoji_map.get(note_type.lower(), "📝")
    header = f"{emoji} BigQuery {note_type} ({date}):\n\n"
    
    # We need to fit within 280 characters.
    # A link on Twitter takes 23 characters regardless of length.
    # Let's count length: header length + tweet body + link length + spacing.
    # Max body length = 280 - len(header) - 23 (link) - 4 (newlines and spacing)
    max_body_len = 280 - len(header) - 23 - 6
    
    body = content_text.strip()
    if len(body) > max_body_len:
        # Cut at word boundary if possible
        body = body[:max_body_len - 3].rsplit(' ', 1)[0] + "..."
        
    tweet = f"{header}{body}\n\nRead more: {link}"
    return tweet

def get_release_notes(force_refresh=False):
    # Try reading from cache
    if not force_refresh and os.path.exists(CACHE_FILE):
        try:
            with open(CACHE_FILE, "r") as f:
                cache_data = json.load(f)
                # Check if cache is still valid
                if time.time() - cache_data.get("timestamp", 0) < CACHE_EXPIRY:
                    return cache_data.get("notes", []), False
        except Exception as e:
            print(f"Error reading cache: {e}")
            
    # Fetch and parse
    print("Fetching release notes from Google Cloud RSS Feed...")
    try:
        response = requests.get(FEED_URL, timeout=15)
        response.raise_for_status()
        feed_data = response.text
    except Exception as e:
        print(f"Error fetching feed: {e}")
        # Return cache if available as a fallback, even if expired
        if os.path.exists(CACHE_FILE):
            try:
                with open(CACHE_FILE, "r") as f:
                    cache_data = json.load(f)
                    return cache_data.get("notes", []), True
            except:
                pass
        raise e

    feed = feedparser.parse(feed_data)
    notes = []
    
    for entry in feed.entries:
        entry_title = entry.get("title", "").strip() # This is usually the date, e.g. "June 23, 2026"
        entry_link = entry.get("link", "").strip()
        entry_id = entry.get("id", "").strip()
        summary_html = entry.get("summary", "").strip()
        
        soup = BeautifulSoup(summary_html, "html.parser")
        h3s = soup.find_all("h3")
        
        if not h3s:
            # Fallback if no h3 is found in the entry
            content_text = soup.get_text().strip()
            # Clean up double newlines
            content_text = "\n".join([line.strip() for line in content_text.splitlines() if line.strip()])
            
            note_id = hashlib.md5(f"{entry_id}_default".encode("utf-8")).hexdigest()
            tweet_text = generate_tweet_text(entry_title, "Update", content_text, entry_link)
            notes.append({
                "id": note_id,
                "date": entry_title,
                "link": entry_link,
                "type": "Update",
                "content_html": summary_html,
                "content_text": content_text,
                "tweet_text": tweet_text
            })
            continue
            
        for i, h3 in enumerate(h3s):
            note_type = h3.get_text().strip()
            
            # Find all sibling elements until the next h3
            content_parts = []
            sibling = h3.next_sibling
            while sibling and sibling.name != "h3":
                content_parts.append(str(sibling))
                sibling = sibling.next_sibling
                
            item_html = "".join(content_parts).strip()
            item_soup = BeautifulSoup(item_html, "html.parser")
            content_text = item_soup.get_text().strip()
            # Clean up double newlines
            content_text = "\n".join([line.strip() for line in content_text.splitlines() if line.strip()])
            
            note_id = hashlib.md5(f"{entry_id}_{i}_{note_type}".encode("utf-8")).hexdigest()
            
            # GCP release notes usually use specific heading IDs, let's build a precise deep link if possible
            # e.g., if link is "...#June_23_2026", we keep it or construct a section link
            # But the entry link itself is good.
            tweet_text = generate_tweet_text(entry_title, note_type, content_text, entry_link)
            
            notes.append({
                "id": note_id,
                "date": entry_title,
                "link": entry_link,
                "type": note_type,
                "content_html": item_html,
                "content_text": content_text,
                "tweet_text": tweet_text
            })

    # Save to cache
    try:
        with open(CACHE_FILE, "w") as f:
            json.dump({
                "timestamp": time.time(),
                "notes": notes
            }, f, indent=2)
    except Exception as e:
        print(f"Error writing cache: {e}")
        
    return notes, False

@app.route("/")
def index():
    return render_template("index.html")

@app.route("/api/notes")
def api_notes():
    force_refresh = request.args.get("refresh", "false").lower() == "true"
    try:
        notes, error_fallback = get_release_notes(force_refresh=force_refresh)
        return jsonify({
            "success": True,
            "notes": notes,
            "cached": not force_refresh and not error_fallback,
            "fallback": error_fallback
        })
    except Exception as e:
        return jsonify({
            "success": False,
            "error": str(e)
        }), 500

if __name__ == "__main__":
    app.run(debug=True, host="0.0.0.0", port=5001)
