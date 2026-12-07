"""
Emails automatiques de Bayt Al-Ilm CATK.

Chaque email est envoyé en HTML (avec le logo et un bouton) et en texte simple,
dans la langue de la personne (français, anglais ou arabe). Un envoi raté ne
bloque jamais l'action de l'utilisateur (inscription, question, etc.).
"""
import logging
from html import escape

from django.conf import settings
from django.core.mail import EmailMultiAlternatives

logger = logging.getLogger(__name__)

BRAND = 'Bayt Al-Ilm CATK'
GREEN = '#0B5D2A'
GOLD = '#BF8B28'

T = {
    'fr': {
        'hello': 'Assalamou aleykoum {name},',
        'hello_anon': 'Assalamou aleykoum,',
        'footer': 'Bibliothèque numérique du Professeur Cheikh Ahmet Tidiane KÉBÉ',
        'auto': 'Cet email a été envoyé automatiquement, merci de ne pas y répondre directement.',
        'button_fallback': 'Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur :',

        'verify_subject': 'Bienvenue ! Confirmez votre adresse email',
        'verify_body': ['Merci de vous être inscrit(e) sur Bayt Al-Ilm CATK, la bibliothèque numérique du Professeur.',
                        'Confirmez votre adresse email pour finaliser votre inscription (lien valable 24 heures).'],
        'verify_button': 'Confirmer mon email',

        'reset_subject': 'Réinitialisation de votre mot de passe',
        'reset_body': ['Vous avez demandé à réinitialiser votre mot de passe.',
                       'Cliquez sur le bouton ci-dessous pour en choisir un nouveau (lien valable 1 heure).',
                       "Si vous n'êtes pas à l'origine de cette demande, ignorez simplement cet email : votre mot de passe ne changera pas."],
        'reset_button': 'Choisir un nouveau mot de passe',

        'changed_subject': 'Votre mot de passe a été modifié',
        'changed_body': ['Le mot de passe de votre compte Bayt Al-Ilm CATK vient d\'être modifié.',
                         "Si ce n'est pas vous, réinitialisez-le immédiatement et contactez-nous."],
        'changed_button': 'Se connecter',

        'received_subject': 'Nous avons bien reçu votre question',
        'received_body': ['Votre question « {title} » a bien été transmise au Professeur.',
                          'Vous recevrez un email dès que la réponse sera publiée. Merci pour votre confiance.'],
        'received_button': 'Voir les questions-réponses',

        'answered_subject': 'Le Professeur a répondu à votre question',
        'answered_body': ['Le Professeur a répondu à votre question « {title} ».',
                          'Vous pouvez écouter ou lire la réponse dès maintenant.'],
        'answered_button': 'Écouter la réponse',
    },
    'en': {
        'hello': 'Assalamu alaykum {name},',
        'hello_anon': 'Assalamu alaykum,',
        'footer': 'Digital library of Professor Cheikh Ahmet Tidiane KÉBÉ',
        'auto': 'This email was sent automatically, please do not reply directly.',
        'button_fallback': 'If the button does not work, copy this link into your browser:',

        'verify_subject': 'Welcome! Please confirm your email address',
        'verify_body': ["Thank you for signing up to Bayt Al-Ilm CATK, the Professor's digital library.",
                        'Please confirm your email address to complete your registration (link valid for 24 hours).'],
        'verify_button': 'Confirm my email',

        'reset_subject': 'Reset your password',
        'reset_body': ['You asked to reset your password.',
                       'Click the button below to choose a new one (link valid for 1 hour).',
                       'If you did not make this request, simply ignore this email: your password will not change.'],
        'reset_button': 'Choose a new password',

        'changed_subject': 'Your password has been changed',
        'changed_body': ['The password of your Bayt Al-Ilm CATK account has just been changed.',
                         'If this was not you, reset it immediately and contact us.'],
        'changed_button': 'Sign in',

        'received_subject': 'We have received your question',
        'received_body': ['Your question "{title}" has been sent to the Professor.',
                          'You will receive an email as soon as the answer is published. Thank you for your trust.'],
        'received_button': 'See questions and answers',

        'answered_subject': 'The Professor has answered your question',
        'answered_body': ['The Professor has answered your question "{title}".',
                          'You can listen to or read the answer now.'],
        'answered_button': 'Listen to the answer',
    },
    'ar': {
        'hello': 'السلام عليكم {name}،',
        'hello_anon': 'السلام عليكم،',
        'footer': 'المكتبة الرقمية للأستاذ الشيخ أحمد التجاني كيبي',
        'auto': 'أُرسلت هذه الرسالة تلقائياً، يُرجى عدم الرد عليها مباشرة.',
        'button_fallback': 'إذا لم يعمل الزر، انسخ هذا الرابط في متصفحك:',

        'verify_subject': 'مرحباً بك! يُرجى تأكيد بريدك الإلكتروني',
        'verify_body': ['شكراً لتسجيلك في بيت العلم CATK، المكتبة الرقمية للأستاذ.',
                        'يُرجى تأكيد بريدك الإلكتروني لإتمام التسجيل (الرابط صالح لمدة 24 ساعة).'],
        'verify_button': 'تأكيد بريدي الإلكتروني',

        'reset_subject': 'إعادة تعيين كلمة المرور',
        'reset_body': ['لقد طلبت إعادة تعيين كلمة المرور.',
                       'اضغط على الزر أدناه لاختيار كلمة مرور جديدة (الرابط صالح لمدة ساعة واحدة).',
                       'إذا لم تقم بهذا الطلب، تجاهل هذه الرسالة ولن تتغير كلمة المرور.'],
        'reset_button': 'اختيار كلمة مرور جديدة',

        'changed_subject': 'تم تغيير كلمة المرور',
        'changed_body': ['تم للتو تغيير كلمة مرور حسابك في بيت العلم CATK.',
                         'إذا لم تكن أنت، أعد تعيينها فوراً وتواصل معنا.'],
        'changed_button': 'تسجيل الدخول',

        'received_subject': 'لقد استلمنا سؤالك',
        'received_body': ['تم إرسال سؤالك «{title}» إلى الأستاذ.',
                          'ستصلك رسالة فور نشر الجواب. شكراً لثقتك.'],
        'received_button': 'عرض الأسئلة والأجوبة',

        'answered_subject': 'أجاب الأستاذ على سؤالك',
        'answered_body': ['أجاب الأستاذ على سؤالك «{title}».',
                          'يمكنك الاستماع إلى الجواب أو قراءته الآن.'],
        'answered_button': 'الاستماع إلى الجواب',
    },
}


def lang_of(value) -> str:
    value = (value or 'fr')[:2].lower()
    return value if value in T else 'fr'


def _frontend(path=''):
    return f"{settings.FRONTEND_URL.rstrip('/')}{path}"


def _html(lang, greeting, paragraphs, button):
    rtl = lang == 'ar'
    direction, align = ('rtl', 'right') if rtl else ('ltr', 'left')
    tr = T[lang]
    paras = ''.join(
        f'<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#333;">{escape(p)}</p>' for p in paragraphs
    )
    btn = ''
    if button:
        label, url = button
        btn = (
            f'<p style="margin:24px 0;text-align:center;"><a href="{escape(url)}" '
            f'style="background:{GREEN};color:#fff;text-decoration:none;padding:12px 26px;border-radius:10px;'
            f'font-weight:bold;font-size:15px;display:inline-block;">{escape(label)}</a></p>'
            f'<p style="margin:0 0 6px;font-size:12px;color:#777;">{escape(tr["button_fallback"])}</p>'
            f'<p style="margin:0 0 14px;font-size:12px;word-break:break-all;"><a href="{escape(url)}" style="color:{GREEN};">{escape(url)}</a></p>'
        )
    logo = _frontend('/logo.png')
    return f"""<!DOCTYPE html><html lang="{lang}" dir="{direction}"><body style="margin:0;padding:0;background:#f5f3ec;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f3ec;padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;border-top:5px solid {GOLD};font-family:Arial,Helvetica,sans-serif;">
<tr><td style="padding:24px 28px 8px;text-align:center;"><img src="{logo}" alt="{BRAND}" width="150" style="max-width:150px;height:auto;"></td></tr>
<tr><td dir="{direction}" style="padding:8px 28px 8px;text-align:{align};">
<p style="margin:0 0 14px;font-size:16px;font-weight:bold;color:{GREEN};">{escape(greeting)}</p>
{paras}{btn}
</td></tr>
<tr><td dir="{direction}" style="padding:16px 28px 24px;border-top:1px solid #eee;text-align:center;font-size:12px;color:#888;line-height:1.5;">
<strong style="color:{GREEN};">{BRAND}</strong><br>{escape(tr['footer'])}<br>{escape(tr['auto'])}
</td></tr></table></td></tr></table></body></html>"""


def send(to, key, lang='fr', name='', button_url=None, **fmt):
    """Envoie l'email « key » (verify, reset, changed, received, answered) à « to »."""
    if not to:
        return False
    lang = lang_of(lang)
    tr = T[lang]
    greeting = tr['hello'].format(name=name) if name else tr['hello_anon']
    paragraphs = [p.format(**fmt) for p in tr[f'{key}_body']]
    button = (tr[f'{key}_button'], button_url) if button_url else None
    text = '\n\n'.join([greeting, *paragraphs] + ([f'{button[0]} : {button_url}'] if button else []) +
                       [f'{BRAND}\n{tr["footer"]}'])
    return deliver(f'{tr[key + "_subject"]} - {BRAND}', text, [to], html=_html(lang, greeting, paragraphs, button))


def deliver(subject, text, recipients, html=None):
    """Envoi bas niveau (avec « Répondre à » si EMAIL_REPLY_TO est défini). Ne lève jamais d'erreur."""
    recipients = [r for r in recipients if r]
    if not recipients:
        return False
    try:
        reply_to = [settings.EMAIL_REPLY_TO] if getattr(settings, 'EMAIL_REPLY_TO', '') else None
        msg = EmailMultiAlternatives(subject, text, settings.DEFAULT_FROM_EMAIL, recipients, reply_to=reply_to)
        if html:
            msg.attach_alternative(html, 'text/html')
        msg.send(fail_silently=False)
        return True
    except Exception:  # noqa: BLE001
        logger.exception("Envoi d'email impossible : %s", subject)
        return False


# ---------------------------------------------------------------------------- raccourcis métier
def verification(user, token):
    return send(user.email, 'verify', getattr(user, 'preferred_language', 'fr'), user.first_name or user.username,
                _frontend(f'/verifier-email?token={token}'))


def password_reset(user, token):
    return send(user.email, 'reset', getattr(user, 'preferred_language', 'fr'), user.first_name or user.username,
                _frontend(f'/reinitialiser-mot-de-passe?token={token}'))


def password_changed(user):
    return send(user.email, 'changed', getattr(user, 'preferred_language', 'fr'), user.first_name or user.username,
                _frontend('/connexion'))


def question_received(question):
    return send(question.submitter_email, 'received', question.submitter_language, question.submitter_name,
                _frontend('/questions'), title=question.title_fr)


def question_answered(question):
    return send(question.submitter_email, 'answered', question.submitter_language, question.submitter_name,
                _frontend(f'/questions/{question.id}'), title=question.title_fr)


def new_question_alert(question, text):
    """Alerte à l'équipe (QUESTIONS_NOTIFY_EMAIL) avec le lien direct vers l'espace Administration."""
    to = getattr(settings, 'QUESTIONS_NOTIFY_EMAIL', '')
    if not to:
        return False
    url = _frontend(f'/administration/questions/{question.id}')
    body = (f"Nouvelle question envoyée sur {BRAND}.\n\n"
            f"De : {question.submitter_name or 'Anonyme'} <{question.submitter_email or 'sans email'}>\n"
            f"Langue : {question.submitter_language}\n"
            f"Titre : {question.title_fr}\n\n{text}\n\nRépondre depuis l'application : {url}")
    return deliver(f'Nouvelle question : {question.title_fr[:80]} - {BRAND}', body, [to])
