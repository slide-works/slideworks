using System.Text.Json;
using System.Text.RegularExpressions;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Tests.Support;
using Quiz = SlideWorks.AcceptanceTests.Journeys.Sw11QuizJourneyTests;

namespace SlideWorks.AcceptanceTests.Journeys;

// Who picked what, after a quiz has been played on the real app. The talk is run as in Sw11QuizJourneyTests, whose steps
// these are.
public class Sw11QuizAfterJourneyTests : AcceptanceTest
{
    [Test]
    public async Task Results_WhenTheTalkEnds_ShouldSayWhoPickedWhat()
    {
        // Twenty seconds: Noor's answer with at most six left is worth 300, and Ploy's is worth more for fourteen seconds.
        var talk = await Quiz.PresentQuizAsync(Page, Context, "speed", "onArrival", 20);
        await using var ployContext = await Quiz.OpenPhoneContextAsync(Browser);
        var ploy = await Quiz.JoinAsync(ployContext, talk);
        await using var noorContext = await Quiz.OpenPhoneContextAsync(Browser);
        var noor = await Quiz.JoinAsync(noorContext, talk);
        var screen = new QuizSlide(talk.AudiencePage);
        var places = new QuizSlidePlaces(talk.AudiencePage);
        var panel = new QuizPanel(Page);

        await Quiz.MoveAsync(talk, "ArrowRight", Quiz.QUIZ);
        await Quiz.NameAsync(ploy, "Ploy");
        await Quiz.NameAsync(noor, "Noor");

        // Ploy is right at once. Noor is wrong.
        await talk.Presenter.PressAsync("ArrowRight");
        await Quiz.AnswerAsync(ploy, 0);
        await Quiz.AnswerAsync(noor, 1);
        await Quiz.ClosedByTheClockAsync(panel.State, ploy, noor);
        await Quiz.PressAsync(panel.Answer, screen.TileCorrect(0));
        await talk.Presenter.PressAsync("ArrowRight");
        await Expect(places.BoardNames).ToHaveTextAsync(["Ploy", "Noor"], Quiz.PushedText);

        // Only Noor answers question 2, late enough to stay behind Ploy.
        await talk.Presenter.PressAsync("ArrowRight");
        await Expect(noor.Clock.Seconds).ToHaveTextAsync(new Regex(@"^[1-6]\s+s$"), new() { Timeout = Quiz.CLOSE_TIMEOUT });
        await Quiz.AnswerAsync(noor, 0);
        await Quiz.ClosedByTheClockAsync(panel.State, noor);
        await Quiz.PressAsync(panel.Answer, screen.TileCorrect(0));
        await talk.Presenter.PressAsync("ArrowRight");
        foreach (var reveal in new[] { "Reveal third place", "Reveal second place", "Reveal the winner" })
        {
            await Expect(panel.Next).ToHaveTextAsync(reveal, Quiz.PushedText);
            await talk.Presenter.PressAsync("ArrowRight");
        }

        await Expect(places.PodiumNames).ToHaveTextAsync(["Noor", "Ploy"], Quiz.PushedText);
        await Expect(new QuizPanelPlaces(Page).Results).ToBeVisibleAsync(Quiz.Pushed);
        await talk.Presenter.Live.End.ClickAsync();
        await Expect(talk.Presenter.Live.GoLive).ToBeVisibleAsync(Quiz.Pushed);

        var deck = new DeckPage(Page);
        var results = new QuizResultsPage(Page);
        var talkResults = new ResultsPage(Page);
        await deck.GotoAsync(talk.DeckId);
        await talkResults.Link.ClickAsync();
        await talkResults.QuizLink.ClickAsync();

        await Expect(results.Page).ToBeVisibleAsync();
        await Expect(results.Questions).ToHaveCountAsync(2);
        await Expect(results.People).ToHaveCountAsync(2);
        var first = results.People.Nth(0);
        var second = results.People.Nth(1);
        await Expect(QuizResultsPage.Name(first)).ToHaveTextAsync("Ploy");
        await Expect(QuizResultsPage.Answers(first).Nth(0)).ToContainTextAsync("A ✓ right");
        await Expect(QuizResultsPage.Answers(first).Nth(0)).ToContainTextAsync("The on-call engineer");
        await Expect(QuizResultsPage.Answers(first).Nth(1)).ToHaveTextAsync("No answer");
        await Expect(QuizResultsPage.Name(second)).ToHaveTextAsync("Noor");
        await Expect(QuizResultsPage.Answers(second).Nth(0)).ToContainTextAsync("B ✕ wrong");
        await Expect(QuizResultsPage.Answers(second).Nth(0)).ToContainTextAsync("Your manager");
        await Expect(QuizResultsPage.Answers(second).Nth(1)).ToContainTextAsync("A ✓ right");

        // Alex may view the deck, and no more.
        var list = await Page.APIRequest.GetAsync($"/api/decks/{talk.DeckId}/quiz-results");
        list.Status.ShouldBe(200, await list.TextAsync());
        var run = JsonDocument.Parse(await list.TextAsync()).RootElement.GetProperty("sessions")[0].GetProperty("run").GetString();
        var shared = await Page.APIRequest.PutAsync($"/api/decks/{talk.DeckId}/sharing", new APIRequestContextOptions
        {
            DataObject = new { level = "named", viewers = new[] { TestUser.Alex.Email } },
            Headers = new Dictionary<string, string> { ["Origin"] = AcceptanceApp.BaseUrl },
        });
        shared.Status.ShouldBe(200, await shared.TextAsync());
        await using var viewerContext = await Browser.NewContextAsync(ContextOptions());
        var viewerPage = await viewerContext.NewPageAsync();
        await SignIn.AsAsync(viewerPage, TestUser.Alex);
        var viewerDeck = new DeckPage(viewerPage);
        var viewerResults = new QuizResultsPage(viewerPage);

        // The deck page, where the owner found the link, is closed to a viewer.
        await viewerDeck.GotoAsync(talk.DeckId);
        await Expect(viewerDeck.NotFound).ToBeVisibleAsync();
        await Expect(new ResultsPage(viewerPage).Link).ToHaveCountAsync(0);
        (await viewerPage.APIRequest.GetAsync($"/api/decks/{talk.DeckId}/quiz-results")).Status.ShouldBe(403);

        await viewerPage.GotoAsync(QuizResultsPage.PathFor(talk.DeckId));
        await Expect(viewerResults.Failed).ToBeVisibleAsync();
        await Expect(viewerResults.Table).ToHaveCountAsync(0);
        await Expect(viewerResults.Page).Not.ToContainTextAsync("Ploy");
        (await viewerPage.APIRequest.GetAsync($"/api/decks/{talk.DeckId}/quiz-results/{run}")).Status.ShouldBe(403);
    }
}
